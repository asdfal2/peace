import { getParticipantCount, getPosts, hasJoined } from "./actions"
import { EqualityMovement } from "@/components/equality-movement"

export const dynamic = "force-dynamic"

export default async function Page() {
  const [count, posts, joined] = await Promise.all([getParticipantCount(), getPosts(), hasJoined()])

  return <EqualityMovement initialCount={count} initialPosts={posts} initialJoined={joined} />
}
