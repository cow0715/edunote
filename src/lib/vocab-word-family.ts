export const normalize=(v:string)=>v.normalize('NFC').trim().replace(/\s+/g,' ').toLowerCase()
export function family(word:string) {
  const w=normalize(word)
  if(!/^[a-z]{5,}$/.test(w))return w
  const root=w.replace(/(?:ization|isation|ation|ition|ence|ance|ment|ness|ity|able|ible|ing|edly|ed|ly|es|s|e)$/,'')
  return root.length>=4?root:w
}
