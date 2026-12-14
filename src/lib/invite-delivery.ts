import {presets} from './talk-presets'

// Construct only a delivery plan. The hold flow never resolves real links or submits to SOLAPI.
export function invitationPlan(parent:boolean,content:string,name:string,path:string,origin:string){
  const preset=presets[parent?'guardian':'invite']
  const text=content.replaceAll('#{학생명}',()=>name)
  return {
    type:'ATA' as const,
    text:[text,preset.button+' '+origin+'/'+path].join('\n'),
    kakaoOptions:{disableSms:false,variables:{'#{학생명}':name,'#{이동경로}':path}},
    preview:{text,button:preset.button}
  }
}
