import {createRoot} from 'react-dom/client'
import {QueryClient,QueryClientProvider} from '@tanstack/react-query'
import {InviteDrawer} from '@/components/course/registration-invite'
const students=['0001','0002','0003'].map((id,i)=>({id,name:'가상 학생 '+i,phone:'010-****-'+id,status:'미가입',classIds:['c'],guardians:[]}))
createRoot(document.getElementById('root')).render(<QueryClientProvider client={new QueryClient()}>
  <InviteDrawer members={students} classId="c" close={()=>{}}/>
</QueryClientProvider>)
