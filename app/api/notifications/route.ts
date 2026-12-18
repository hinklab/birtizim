import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

export async function GET() {
  try {
    const supabase = await createClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()

    if (!user) {
      return NextResponse.json({ notifications: [] })
    }

    const { data: employee } = await supabase
      .from('employees')
      .select('id')
      .eq('auth_user_id', user.id)
      .maybeSingle()

    if (!employee) {
      return NextResponse.json({ notifications: [] })
    }

    const { data, error } = await supabase
      .from('notifications')
      .select('id, type, title, message, link, is_read, created_at')
      .eq('employee_id', employee.id)
      .order('created_at', { ascending: false })
      .limit(10)

    if (error) {
      // Table doesn't exist yet in database, return empty array safely
      return NextResponse.json({ notifications: [] })
    }

    return NextResponse.json({ notifications: data || [] })
  } catch {
    return NextResponse.json({ notifications: [] })
  }
}

export async function PATCH(req: Request) {
  try {
    const supabase = await createClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()

    if (!user) {
      return NextResponse.json({ success: false }, { status: 401 })
    }

    const body = await req.json()
    const { id, all, employeeId } = body

    if (all && employeeId) {
      await supabase.from('notifications').update({ is_read: true }).eq('employee_id', employeeId)
    } else if (id) {
      await supabase.from('notifications').update({ is_read: true }).eq('id', id)
    }

    return NextResponse.json({ success: true })
  } catch {
    return NextResponse.json({ success: false })
  }
}
