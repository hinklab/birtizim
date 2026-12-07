import { ModuleEmpty } from '@/components/layout/ModuleEmpty'

export default function MarketingPage() {
  return (
    <ModuleEmpty
      id="marketing"
      planned={[
        'Reklama manbalari va ularning natijasi',
        'Aksiyalar va promokodlar',
        'SMS va Telegram tarqatmalari',
      ]}
    />
  )
}
