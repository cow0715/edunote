import { redirect } from 'next/navigation'
export default function LegacyMaterials() {
  redirect('/materials?view=teacher_mock')
}
