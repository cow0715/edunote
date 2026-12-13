import WeekScreen from '../week-screen'

export default function Page({params}:{params:Promise<{classId:string;weekId:string}>}) {
  return <WeekScreen params={params} view="settings"/>
}
