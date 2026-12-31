import WeekRouter from './week-router'

export const maxDuration=300

export default function Page({params}:{params:Promise<{classId:string;weekId:string}>}) {
  return <WeekRouter params={params} view="home"/>
}
