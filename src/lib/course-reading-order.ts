import { z } from 'zod'

const color = z.string().regex(/^#[\da-f]{3,8}$/i)
const width = z.number().min(0).max(64)
const stroke = z.enum(['solid','double','dotted','dashed','wavy'])
const border = z.object({ color, width_px:width, style:stroke.optional() })
const box = z.object({ background_color:color.optional(), border_top:border.optional(), border_right:border.optional(),
  border_bottom:border.optional(), border_left:border.optional() })
export const textStylesSchema = z.record(z.string(),z.object({
  color:color.optional(), background_color:color.optional(), font_weight:z.number().min(1).max(1000).optional(),
  font_style:z.enum(['normal','italic','oblique']).optional(), font_size_pt:z.number().positive().max(150).optional(),
  font_family:z.string().regex(/^[\p{L}\p{N} '",_-]+$/u).optional(),
  lines:z.array(z.object({kind:z.literal('underline'),via:z.enum(['text-decoration','border-bottom']),
    color,style:stroke,thickness_px:width,offset_px:width})).optional(),
}))
const segments = z.array(z.object({text:z.string(),style:z.string(),tags:z.array(z.string()).optional(),break:z.string().optional()}))
const rich = z.object({text:z.string().optional(),segments:segments.optional()})
const entry = rich.extend({ no:z.string().optional(), question:z.number().optional(),answer:z.string().optional(),
  box:box.optional(),key:z.string().optional(),correct:z.boolean().optional(),en:rich.optional(),ko:rich.optional(),why:rich.optional(),
}).catchall(z.json())
const base = rich.extend({id:z.string(),type:z.enum(['heading','stem','paragraph','section','box','footnote','choices','answer','table','chips','fx_table','judge','solution']),
  page:z.number().int().positive().optional(),questions:z.array(z.number().int()),role:z.string().optional(),title:z.string().optional(),
  layout:z.string().optional(),marker:z.string().optional(),box:box.optional(),items:z.array(entry).optional(),
  columns:z.array(z.string()).optional(),rows:z.array(z.union([z.array(rich),z.preprocess(value => {
    if (value && typeof value==='object' && 'role' in value && value.role==='step' && 'no' in value && value.no===null)
      return {...value,no:undefined}
    return value
  },entry)])).optional(),
  fx_line:z.object({formula:rich,arrow:z.string(),answer:z.string()}).optional(),
  head:z.union([rich,z.array(z.string()).transform(labels=>({text:labels.join(' · ')}))]).optional(),reasons:z.array(rich).optional(),
}).catchall(z.json())
export type ReadingBlock = z.infer<typeof base> & { children?: ReadingBlock[] }
export const readingBlockSchema: z.ZodType<ReadingBlock> = z.lazy(()=>base.extend({children:z.array(readingBlockSchema).optional()})
  .refine(b=>b.page!==undefined || (b.type==='stem' && !!b.extensions && typeof b.extensions==='object' &&
    'origin' in b.extensions && b.extensions.origin==='exam_layout'), {message:'해설 쪽수 확인 필요'}) as z.ZodType<ReadingBlock>)
export type TextStyles = z.infer<typeof textStylesSchema>
export type RichText = z.infer<typeof rich>
export type BlockBox = z.infer<typeof box>

