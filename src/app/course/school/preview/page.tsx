import {redirect} from 'next/navigation'
export default function OldPreview(){redirect(process.env.NODE_ENV==='development'?'/share/demo-half':'/course')}
