"use server"

import { sql, type Post, type Comment } from "@/lib/db"
import { revalidatePath } from "next/cache"
import { cookies } from "next/headers"

const MAX_RECORDS = 999
const JOINED_COOKIE = "equality_joined"
// Posts automatically reset (are hidden and purged) after this many days.
const POST_TTL_DAYS = 3

export async function getParticipantCount(): Promise<number> {
  const rows = (await sql`SELECT COUNT(*)::int AS count FROM participants`) as { count: number }[]
  return rows[0]?.count ?? 0
}

export async function hasJoined(): Promise<boolean> {
  const store = await cookies()
  return store.get(JOINED_COOKIE)?.value === "1"
}

export async function getPosts(): Promise<Post[]> {
  // Purge posts older than the TTL so the feed effectively resets after 3 days.
  await sql`DELETE FROM posts WHERE created_at < now() - (${POST_TTL_DAYS} || ' days')::interval`
  const rows = (await sql`
    SELECT id, author_name, title, body, image, created_at
    FROM posts
    WHERE created_at > now() - (${POST_TTL_DAYS} || ' days')::interval
    ORDER BY created_at DESC
  `) as Post[]
  return rows
}

export async function joinMovement(): Promise<{ ok: boolean; count: number; message?: string }> {
  const current = await getParticipantCount()

  if (await hasJoined()) {
    return { ok: false, count: current, message: "이미 참여하셨습니다. 감사합니다!" }
  }
  if (current >= MAX_RECORDS) {
    return { ok: false, count: current, message: "참여 인원이 최대치에 도달했어요." }
  }

  await sql`INSERT INTO participants DEFAULT VALUES`

  // Cookie attributes must differ by environment:
  // - Production / v0 preview (HTTPS, possibly cross-site iframe): SameSite=None
  //   requires Secure.
  // - Local dev over http://localhost: browsers REJECT `Secure` cookies, so we
  //   must use SameSite=Lax without Secure or the cookie is silently dropped.
  const isProd = process.env.NODE_ENV === "production"
  const store = await cookies()
  store.set(JOINED_COOKIE, "1", {
    httpOnly: true,
    sameSite: isProd ? "none" : "lax",
    secure: isProd,
    path: "/",
    maxAge: 60 * 60 * 24 * 365, // 1 year
  })

  const count = current + 1
  revalidatePath("/")
  return { ok: true, count }
}

export async function createPost(input: {
  author: string
  title: string
  body: string
  image?: string
}): Promise<{ ok: boolean; message?: string }> {
  const author = input.author.trim() || "익명"
  const title = input.title.trim()
  const body = input.body.trim()
  // Image is optional — posts can be published without a photo.
  const image = input.image?.trim() ?? ""

  if (!title || !body) {
    return { ok: false, message: "제목과 내용을 입력해 주세요." }
  }
  // Guard against oversized payloads (e.g. huge data URLs).
  if (image.length > 3_500_000) {
    return { ok: false, message: "사진 용량이 너무 큽니다. 더 작은 이미지를 사용해 주세요." }
  }

  await sql`
    INSERT INTO posts (author_name, title, body, image)
    VALUES (${author}, ${title}, ${body}, ${image})
  `
  revalidatePath("/")
  return { ok: true }
}

/* ----------------------------------- Admin ----------------------------------- */

// Admin key is fixed in code. Because it's only ever entered on the owner's own
// machine, deletion effectively only works there.
const ADMIN_KEY = "myname2424"

function isValidAdminKey(key: string): boolean {
  return key.trim() === ADMIN_KEY
}

export async function verifyAdmin(key: string): Promise<{ ok: boolean; message?: string }> {
  if (!isValidAdminKey(key)) {
    return { ok: false, message: "관리자 키가 올바르지 않아요." }
  }
  return { ok: true }
}

export async function deletePost(id: number, key: string): Promise<{ ok: boolean; message?: string }> {
  if (!isValidAdminKey(key.trim())) {
    return { ok: false, message: "관리자 권한이 없어요." }
  }
  // Remove the post and any comments attached to it.
  await sql`DELETE FROM comments WHERE post_id = ${id}`
  await sql`DELETE FROM posts WHERE id = ${id}`
  revalidatePath("/")
  return { ok: true }
}

/* ---------------------------------- Comments --------------------------------- */

export async function getComments(postId: number): Promise<Comment[]> {
  const rows = (await sql`
    SELECT id, post_id, parent_id, body, likes, created_at
    FROM comments
    WHERE post_id = ${postId}
    ORDER BY created_at ASC
  `) as Comment[]
  return rows
}

export async function createComment(input: {
  postId: number
  parentId: number | null
  body: string
}): Promise<{ ok: boolean; message?: string; comments?: Comment[] }> {
  const body = input.body.trim()
  if (!body) {
    return { ok: false, message: "내용을 입력해 주세요." }
  }
  if (body.length > 2000) {
    return { ok: false, message: "댓글이 너무 깁니다." }
  }

  await sql`
    INSERT INTO comments (post_id, parent_id, body)
    VALUES (${input.postId}, ${input.parentId}, ${body})
  `
  const comments = await getComments(input.postId)
  return { ok: true, comments }
}

export async function likeComment(
  commentId: number,
  postId: number,
  liked: boolean,
): Promise<{ ok: boolean; comments?: Comment[] }> {
  // `liked` reflects the client's new intent: true = add a like, false = remove.
  if (liked) {
    await sql`UPDATE comments SET likes = likes + 1 WHERE id = ${commentId}`
  } else {
    await sql`UPDATE comments SET likes = GREATEST(likes - 1, 0) WHERE id = ${commentId}`
  }
  const comments = await getComments(postId)
  return { ok: true, comments }
}
