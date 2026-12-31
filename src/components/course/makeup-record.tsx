'use client'
import { AlertMessage } from '@/components/ui/interaction'
import { Input as FieldInput } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'

import { useSearchParams } from 'next/navigation'
import { ActionForm } from './action-form'

type Student = { id: string; name: string }

export function RecordStudentSelect({ students }: { students: Student[] }) {
  return <label className="flex min-w-0 flex-wrap items-center gap-2">학생
    <NativeSelect className="h-11 min-w-0 max-w-full text-base sm:text-sm" name="studentId" required defaultValue="">
      <option value="" disabled>학생 선택</option>
      {students.map(student => <option key={student.id} value={student.id}>{student.name}</option>)}
    </NativeSelect>
  </label>
}

export function MakeupRecord({ fields, students, weekLabel }: {
  fields: { classId: string; weekId: string; role: string }
  students: Student[]
  weekLabel: string
}) {
  const search = useSearchParams()
  const targets = fields.role === 'assistant' ? [] : search?.getAll('makeup') ?? []
  // A deep link may only select a student in the server-provided roster for this week.
  const recipient = targets.length === 1 && targets[0] ? students.find(s => s.id === targets[0]) : undefined
  const targeted = targets.length > 0
  const key = [fields.classId, fields.weekId, recipient?.id ?? (targeted ? 'invalid' : 'generic')].join('/')
  return <details key={key} name="record-kind" open={targeted} className="min-w-0 rounded-xl border px-3">
    <summary className="min-h-11 content-center font-semibold">유튜브 보강 링크 · {recipient?.name ?? '학생 한 명'}</summary>
    {!students.length ? <p role="status" className="pb-3 text-sm">이번 주에 보강을 안내할 학생이 없습니다.</p> :
      <ActionForm fields={{
        ...fields, op: 'activity', kind: 'makeup', title: weekLabel + ' 보강 영상',
        ...(recipient ? { studentId: recipient.id } : {}),
      }} label={recipient ? recipient.name + ' 학생 화면에 링크 공유' : '학생 화면에 링크 공유'}>
        {targeted && !recipient && <AlertMessage className="text-sm text-destructive">
          이번 주 명단에서 대상을 확인할 수 없습니다. 학생을 다시 선택하세요.
        </AlertMessage>}
        {!recipient && <RecordStudentSelect students={students}/>}
        <label className="min-w-0">유튜브 링크
          <FieldInput className="mt-1 block h-11 w-full min-w-0 text-base sm:text-sm" type="url" inputMode="url"
            name="url" required autoComplete="off" spellCheck={false} placeholder="https://youtu.be/…"/>
        </label>
        <p className="text-xs text-muted-foreground">{fields.role==='assistant'?'학생의 수업 화면에만 링크를 표시합니다.':'공개하면 발송 설정에 따라 선택한 학생에게 보강 영상 알림톡을 보냅니다.'}</p>
      </ActionForm>}
  </details>
}
