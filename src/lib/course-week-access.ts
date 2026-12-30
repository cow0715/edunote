type Lesson = {id:string; class_id:string; start_date:string|null}

export function enrolledForLesson(week:Pick<Lesson,"class_id"|"start_date">, starts:ReadonlyMap<string,string>) {
  const start=starts.get(week.class_id)
  return !!week.start_date && !!start && week.start_date>=start
}

export function courseWeekScope<T extends Lesson>(lessons:T[], starts:ReadonlyMap<string,string>) {
  const weeks=lessons.filter(w=>enrolledForLesson(w,starts))
  return {weeks,weekIds:weeks.map(w=>w.id)}
}

// Show the first upcoming lesson before a student's own classes start, even without materials.
export function firstUpcomingLessons(weeks:Lesson[], today:string) {
  const first=new Map<string,Lesson>()
  for(const w of weeks){
    if(!w.start_date)continue
    const current=first.get(w.class_id)
    if(!current?.start_date||w.start_date<current.start_date)first.set(w.class_id,w)
  }
  return new Set([...first.values()].filter(w=>w.start_date && w.start_date>today).map(w=>w.id))
}
