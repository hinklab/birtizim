import { NextRequest, NextResponse } from 'next/server'
import { createClient as createServerClient } from '@/lib/supabase/server'
import { createClient as createAdminClient } from '@supabase/supabase-js'

function getAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!
  return createAdminClient(url, serviceKey)
}

export async function GET() {
  try {
    const supabase = await createServerClient()
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser()

    if (authError || !user) {
      return NextResponse.json({ error: 'Avtorizatsiyadan ötilmagan' }, { status: 401 })
    }

    const admin = getAdminClient()
    const { data: employee } = await admin
      .from('employees')
      .select('*')
      .eq('auth_user_id', user.id)
      .maybeSingle()

    const metadata = user.user_metadata || {}

    return NextResponse.json({
      id: user.id,
      email: user.email,
      fullName: employee?.full_name || metadata.full_name || user.email?.split('@')[0] || '',
      phone: employee?.phone || metadata.phone || '',
      role: employee?.role || '',
      avatarUrl: metadata.avatar_url || '',
      employeeId: employee?.id || metadata.employee_id || null,
    })
  } catch (err: any) {
    console.error('Error in GET /api/user/profile:', err)
    return NextResponse.json(
      { error: err.message || 'Server xatosi' },
      { status: 500 }
    )
  }
}

export async function POST(req: NextRequest) {
  try {
    const supabase = await createServerClient()
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser()

    if (authError || !user) {
      return NextResponse.json({ error: 'Avtorizatsiyadan ötilmagan' }, { status: 401 })
    }

    const admin = getAdminClient()
    const formData = await req.formData()

    const fullName = formData.get('fullName')?.toString()?.trim() ?? ''
    const phone = formData.get('phone')?.toString()?.trim() ?? ''
    const removeAvatar = formData.get('removeAvatar')?.toString() === 'true'
    const avatarFile = formData.get('avatarFile') as File | null
    const newPassword = formData.get('newPassword')?.toString()?.trim() ?? ''

    let avatarUrl: string | undefined = undefined

    // 1. Process Avatar
    if (removeAvatar) {
      avatarUrl = ''
    } else if (avatarFile && avatarFile.size > 0) {
      // Validate file type
      const allowedTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif']
      if (!allowedTypes.includes(avatarFile.type)) {
        return NextResponse.json(
          { error: 'Faqat rasm fayllari (JPEG, PNG, WebP, GIF) qabul qilinadi' },
          { status: 400 }
        )
      }

      // Max size: 5MB
      if (avatarFile.size > 5 * 1024 * 1024) {
        return NextResponse.json(
          { error: 'Rasm hajmi 5MB dan oşmasligi kerak' },
          { status: 400 }
        )
      }

      const buffer = Buffer.from(await avatarFile.arrayBuffer())
      const extension = avatarFile.type.split('/')[1] || 'png'
      const fileName = `${user.id}-${Date.now()}.${extension}`

      const { data: uploadData, error: uploadError } = await admin.storage
        .from('avatars')
        .upload(fileName, buffer, {
          contentType: avatarFile.type,
          upsert: true,
        })

      if (uploadError) {
        console.error('Avatar upload error:', uploadError)
        return NextResponse.json(
          { error: 'Rasmni saqlaşda xatolik yuz berdi' },
          { status: 500 }
        )
      }

      const { data: publicUrlData } = admin.storage
        .from('avatars')
        .getPublicUrl(uploadData.path)

      avatarUrl = publicUrlData.publicUrl
    }

    // 2. Update user metadata
    const currentMetadata = user.user_metadata || {}
    const updatedMetadata: Record<string, any> = {
      ...currentMetadata,
      full_name: fullName || currentMetadata.full_name || '',
      phone: phone,
    }

    if (avatarUrl !== undefined) {
      updatedMetadata.avatar_url = avatarUrl
    }

    const authUpdates: { user_metadata: any; password?: string } = {
      user_metadata: updatedMetadata,
    }

    if (newPassword) {
      if (newPassword.length < 6) {
        return NextResponse.json(
          { error: 'Yangi parol kamida 6 ta belgidan iborat bölişi kerak' },
          { status: 400 }
        )
      }
      authUpdates.password = newPassword
    }

    const { error: updateUserError } = await admin.auth.admin.updateUserById(
      user.id,
      authUpdates
    )

    if (updateUserError) {
      console.error('Update user auth error:', updateUserError)
      return NextResponse.json(
        { error: updateUserError.message || 'Foydalanuvçi ma\'lumotlarini yangilaşda xatolik' },
        { status: 500 }
      )
    }

    // 3. Update employee record if exists
    const { data: employee } = await admin
      .from('employees')
      .select('*')
      .eq('auth_user_id', user.id)
      .maybeSingle()

    let employeeRole = ''
    let employeeId = null

    if (employee) {
      employeeRole = employee.role || ''
      employeeId = employee.id
      const { error: empError } = await admin
        .from('employees')
        .update({
          full_name: fullName || employee.full_name,
          phone: phone || null,
        })
        .eq('id', employee.id)

      if (empError) {
        console.error('Error updating employee table:', empError)
      }
    } else {
      // If employee record doesn't exist by auth_user_id, check by email
      const { data: empByEmail } = await admin
        .from('employees')
        .select('*')
        .eq('email', user.email)
        .maybeSingle()

      if (empByEmail) {
        employeeRole = empByEmail.role || ''
        employeeId = empByEmail.id
        await admin
          .from('employees')
          .update({
            auth_user_id: user.id,
            full_name: fullName || empByEmail.full_name,
            phone: phone || null,
          })
          .eq('id', empByEmail.id)
      }
    }

    return NextResponse.json({
      success: true,
      user: {
        id: user.id,
        email: user.email,
        fullName: fullName || updatedMetadata.full_name,
        phone: phone,
        role: employeeRole,
        avatarUrl: updatedMetadata.avatar_url || '',
        employeeId: employeeId,
      },
    })
  } catch (err: any) {
    console.error('Error in POST /api/user/profile:', err)
    return NextResponse.json(
      { error: err.message || 'Server xatosi' },
      { status: 500 }
    )
  }
}
