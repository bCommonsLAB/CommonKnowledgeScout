/**
 * Standard-Flow-Seed ueber das echte `TemplateRepository` (nur Server).
 *
 * Getrennt von `flow-seed.ts`, weil jene Datei auch in Client-Seiten landet
 * (`builtin-creation-templates`); ein Import der Datenhaltung dort bricht den
 * Build (`node:`-Module im Browser-Bundle, Welle P1).
 */

import { TemplateRepository } from '@/lib/repositories/template-repo'
import { seedStandardCaptureFlow, type FlowSeedRepoPort, type FlowSeedResult } from './flow-seed'

/** Seedet den Standard-Flow einer Library ueber das `TemplateRepository`. */
export async function seedStandardCaptureFlowForLibrary(
  libraryId: string,
  userEmail: string,
): Promise<FlowSeedResult> {
  const port: FlowSeedRepoPort = {
    exists: (name, lib) => TemplateRepository.exists(name, lib),
    create: (doc) => TemplateRepository.create(doc),
  }
  return seedStandardCaptureFlow(port, { libraryId, userEmail })
}
