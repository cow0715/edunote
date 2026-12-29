type Lesson = {id:string; class_id:string; start_date:string|null}
type Grant = {week_id:string; mock:boolean; vocab:boolean; material:boolean}

export function enrolledForLesson(week:Pick<Lesson,"class_id"|"start_date">, starts:ReadonlyMap<string,string>) {
  const start=starts.get(week.class_id)
  return !!week.start_date && !!start && week.start_date>=start
}

export function hasWeekGrant(grant:Grant) {
  return grant.mock || grant.vocab || grant.material
}

// An extra lesson never grants homework or attendance. Keep the three permissions independent.
export function courseWeekScope<T extends Lesson>(lessons:T[], starts:ReadonlyMap<string,string>, grants:Grant[]) {
  const examWeeks=new Set(lessons.filter(w=>enrolledForLesson(w,starts)).map(w=>w.id))
  const extra=new Map(grants.filter(hasWeekGrant).map(g=>[g.week_id,g]))
  const weeks=lessons.filter(w=>w.start_date && (examWeeks.has(w.id)||extra.has(w.id)))
  const vocabWeeks=new Set(weeks.filter(w=>examWeeks.has(w.id)||extra.get(w.id)?.vocab).map(w=>w.id))
  return {weeks,weekIds:weeks.map(w=>w.id),examWeeks,vocabWeeks,extra}
}

// Show the first upcoming lesson before a student's own classes start, even without materials.
export function firstUpcomingLessons(weeks:Lesson[], enrolled:ReadonlySet<string>, today:string) {
  const first=new Map<string,Lesson>()
  for(const w of weeks){
    if(!enrolled.has(w.id)||!w.start_date)continue
    const current=first.get(w.class_id)
    if(!current?.start_date||w.start_date<current.start_date)first.set(w.class_id,w)
  }
  return new Set([...first.values()].filter(w=>w.start_date && w.start_date>today).map(w=>w.id))
}
