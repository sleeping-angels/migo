import { z } from 'zod';
import { stringToDate } from '../codecs.js';
import { languageSchema } from '../enums.js';

/** An active knowledge-base entry, as `/faq` and chat answers use it. */
export const faqEntrySchema = z.object({
  id: z.uuid(),
  title: z.string(),
  body: z.string(),
  language: languageSchema,
});
export type FaqEntry = z.infer<typeof faqEntrySchema>;

/** An entry as admins manage it, retired ones included. */
export const knowledgeEntrySchema = faqEntrySchema.extend({
  /** False once retired: hidden from `/faq` and chat answers. */
  isActive: z.boolean(),
  updatedAt: stringToDate,
});
export type KnowledgeEntry = z.infer<typeof knowledgeEntrySchema>;

export const knowledgeEntryIdParamsSchema = z.object({ id: z.uuid() });

const titleSchema = z.string().trim().min(1, 'Enter a title').max(200);
const bodySchema = z.string().trim().min(1, 'Enter an answer').max(5000);

/** What the add and edit dialogs ask for. Entries start active. */
export const knowledgeEntryCreateSchema = z.object({
  title: titleSchema,
  body: bodySchema,
  language: languageSchema,
});
export type KnowledgeEntryCreate = z.infer<typeof knowledgeEntryCreateSchema>;

/** Every editable field; callers send the unchanged ones as they are. */
export const knowledgeEntryUpdateSchema = z
  .object({
    title: titleSchema,
    body: bodySchema,
    language: languageSchema,
    isActive: z.boolean(),
  })
  .partial()
  .refine((changes) => Object.keys(changes).length > 0, {
    message: 'Nothing to change',
  });
export type KnowledgeEntryUpdate = z.infer<typeof knowledgeEntryUpdateSchema>;
