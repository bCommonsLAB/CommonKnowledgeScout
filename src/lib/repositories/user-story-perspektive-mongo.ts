/**
 * @fileoverview Domaene `user_story_perspektiven` in MongoDB (Server), Welle P3.
 *
 * Schnittstelle in `chats-speicher.ts`, Fassade `user-story-perspektive-repo.ts`.
 * Abfragen unveraendert aus dem frueheren Repo.
 */

import 'server-only'
import type { Collection } from 'mongodb'
import type { ProfilPerspektiveDto } from '@ks/contracts'
import { getCollection } from '@/lib/mongodb-service'
import type { PerspektivenSpeicher } from './chats-speicher'

const COLLECTION_NAME = 'user_story_perspektiven'

interface UserStoryPerspektiveDoc extends ProfilPerspektiveDto {
  userEmail: string
  updatedAt: string
}

let indexBereit = false

async function sammlung(): Promise<Collection<UserStoryPerspektiveDoc>> {
  const col = await getCollection<UserStoryPerspektiveDoc>(COLLECTION_NAME)
  if (!indexBereit) {
    await col.createIndex({ userEmail: 1 }, { unique: true, name: 'user_email_unique' })
    indexBereit = true
  }
  return col
}

export function mongoPerspektiven(): PerspektivenSpeicher {
  return {
    async lesen(userEmail) {
      const col = await sammlung()
      return col.findOne({ userEmail }, { projection: { _id: 0, userEmail: 0, updatedAt: 0 } })
    },
    async setzen(userEmail, perspektive, updatedAt) {
      const col = await sammlung()
      await col.updateOne({ userEmail }, { $set: { ...perspektive, userEmail, updatedAt } }, { upsert: true })
    },
  }
}
