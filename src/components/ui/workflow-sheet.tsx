'use client'

import type { ReactNode } from 'react'
import { Button } from './button'
import { Sheet, SheetTrigger, SheetContent, SheetHeader, SheetTitle, SheetDescription, SheetFooter, SheetClose } from './sheet'

export function WorkflowSheet({trigger,title,description,children,done='확인',open,onOpenChange}:{
  trigger:string;title:string;description:string;children:ReactNode
  done?:string;open?:boolean;onOpenChange?:(value:boolean)=>void
}){
  return <Sheet open={open} onOpenChange={onOpenChange}>
    <SheetTrigger asChild><Button type="button" variant="secondary" className="min-h-11">{trigger}</Button></SheetTrigger>
    <SheetContent className="gap-0 sm:max-w-md">
      <SheetHeader className="px-5 pt-6 pr-14">
        <SheetTitle>{title}</SheetTitle>
        <SheetDescription>{description}</SheetDescription>
      </SheetHeader>
      <div className="grid min-h-0 gap-4 overflow-y-auto overscroll-contain px-5 py-3">{children}</div>
      <SheetFooter className="shrink-0 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <SheetClose asChild><Button type="button" size="lg" className="min-h-[52px] w-full">{done}</Button></SheetClose>
      </SheetFooter>
    </SheetContent>
  </Sheet>
}
