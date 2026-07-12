"use client"

import type React from "react"
import { useEffect, useMemo, useState, useTransition } from "react"
import { Heart, Loader2, MessageCircle, CornerDownRight, Send } from "lucide-react"
import { createComment, getComments, likeComment } from "@/app/actions"
import type { Comment } from "@/lib/db"
import { safeGet, safeSet } from "@/lib/safe-storage"

const LIKED_KEY = "equality_liked_comments"

function seoulParts(iso: string) {
  const kst = new Date(new Date(iso).getTime() + 9 * 60 * 60 * 1000)
  return {
    month: kst.getUTCMonth() + 1,
    day: kst.getUTCDate(),
    hour: kst.getUTCHours(),
    minute: kst.getUTCMinutes(),
  }
}

function formatCommentDate(iso: string) {
  const { month, day, hour, minute } = seoulParts(iso)
  const period = hour < 12 ? "오전" : "오후"
  const h12 = hour % 12 === 0 ? 12 : hour % 12
  return `${month}월 ${day}일 ${period} ${h12}:${String(minute).padStart(2, "0")}`
}

function readLikedSet(): Set<number> {
  const raw = safeGet(LIKED_KEY)
  if (!raw) return new Set()
  try {
    const arr = JSON.parse(raw) as number[]
    return new Set(Array.isArray(arr) ? arr : [])
  } catch {
    return new Set()
  }
}

export function CommentsSection({ postId }: { postId: number }) {
  const [comments, setComments] = useState<Comment[]>([])
  const [loading, setLoading] = useState(true)
  const [liked, setLiked] = useState<Set<number>>(new Set())

  const [body, setBody] = useState("")
  const [replyTo, setReplyTo] = useState<number | null>(null)
  const [replyBody, setReplyBody] = useState("")
  const [isPending, startTransition] = useTransition()

  useEffect(() => {
    setLiked(readLikedSet())
    let active = true
    getComments(postId)
      .then((rows) => {
        if (active) setComments(rows)
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [postId])

  // Group replies by their parent comment id.
  const { roots, repliesByParent } = useMemo(() => {
    const roots: Comment[] = []
    const repliesByParent = new Map<number, Comment[]>()
    for (const c of comments) {
      if (c.parent_id === null) {
        roots.push(c)
      } else {
        const list = repliesByParent.get(c.parent_id) ?? []
        list.push(c)
        repliesByParent.set(c.parent_id, list)
      }
    }
    return { roots, repliesByParent }
  }, [comments])

  function submitComment(parentId: number | null, text: string) {
    const value = text.trim()
    if (!value || isPending) return
    startTransition(async () => {
      const result = await createComment({ postId, parentId, body: value })
      if (result.ok && result.comments) {
        setComments(result.comments)
        if (parentId === null) {
          setBody("")
        } else {
          setReplyBody("")
          setReplyTo(null)
        }
      } else {
        alert(result.message ?? "댓글 등록에 실패했어요.")
      }
    })
  }

  function toggleLike(comment: Comment) {
    const isLiked = liked.has(comment.id)
    const nextLiked = new Set(liked)
    if (isLiked) {
      nextLiked.delete(comment.id)
    } else {
      nextLiked.add(comment.id)
    }
    setLiked(nextLiked)
    safeSet(LIKED_KEY, JSON.stringify([...nextLiked]))

    // Optimistically update the count, then confirm with the server.
    setComments((prev) =>
      prev.map((c) => (c.id === comment.id ? { ...c, likes: Math.max(0, c.likes + (isLiked ? -1 : 1)) } : c)),
    )
    startTransition(async () => {
      const result = await likeComment(comment.id, postId, !isLiked)
      if (result.ok && result.comments) setComments(result.comments)
    })
  }

  const totalCount = comments.length

  function renderComment(comment: Comment, isReply: boolean) {
    const isLiked = liked.has(comment.id)
    return (
      <div key={comment.id} className={isReply ? "flex gap-2" : ""}>
        {isReply && <CornerDownRight className="mt-3 size-4 shrink-0 text-muted-foreground" />}
        <div className="flex-1 rounded-xl border border-border bg-background p-3">
          <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-foreground">{comment.body}</p>
          <div className="mt-2 flex items-center gap-4 text-xs text-muted-foreground">
            <span>{formatCommentDate(comment.created_at)}</span>
            <button
              type="button"
              onClick={() => toggleLike(comment)}
              className={`inline-flex items-center gap-1 transition ${
                isLiked ? "font-semibold text-primary" : "hover:text-foreground"
              }`}
            >
              <Heart className={`size-3.5 ${isLiked ? "fill-current" : ""}`} />
              <span>{comment.likes}</span>
            </button>
            {!isReply && (
              <button
                type="button"
                onClick={() => {
                  setReplyTo(replyTo === comment.id ? null : comment.id)
                  setReplyBody("")
                }}
                className="inline-flex items-center gap-1 transition hover:text-foreground"
              >
                <MessageCircle className="size-3.5" />
                <span>답글</span>
              </button>
            )}
          </div>

          {!isReply && replyTo === comment.id && (
            <div className="mt-3 flex items-start gap-2">
              <textarea
                rows={2}
                value={replyBody}
                onChange={(e) => setReplyBody(e.target.value)}
                placeholder="답글을 입력하세요..."
                className="w-full resize-none rounded-lg border border-border bg-card px-3 py-2 text-sm text-foreground transition placeholder:text-muted-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
              />
              <button
                type="button"
                disabled={isPending || !replyBody.trim()}
                onClick={() => submitComment(comment.id, replyBody)}
                className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground transition hover:opacity-95 disabled:opacity-50"
                aria-label="답글 등록"
              >
                {isPending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
              </button>
            </div>
          )}
        </div>
      </div>
    )
  }

  return (
    <div className="border-t border-border pt-5">
      <h5 className="mb-4 flex items-center gap-2 font-bold text-card-foreground">
        <MessageCircle className="size-4 text-primary" />
        <span>댓글 {totalCount}</span>
      </h5>

      {/* New comment box */}
      <div className="mb-5 flex items-start gap-2">
        <textarea
          rows={2}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder="따뜻한 댓글을 남겨주세요..."
          className="w-full resize-none rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground transition placeholder:text-muted-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
        />
        <button
          type="button"
          disabled={isPending || !body.trim()}
          onClick={() => submitComment(null, body)}
          className="flex h-[52px] shrink-0 items-center gap-1.5 rounded-lg bg-primary px-4 font-semibold text-primary-foreground transition hover:opacity-95 disabled:opacity-50"
        >
          {isPending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
          <span className="hidden sm:inline">등록</span>
        </button>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-6 text-muted-foreground">
          <Loader2 className="size-5 animate-spin" />
        </div>
      ) : roots.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">아직 댓글이 없어요. 첫 댓글을 남겨보세요!</p>
      ) : (
        <div className="flex flex-col gap-3">
          {roots.map((root) => (
            <div key={root.id} className="flex flex-col gap-2">
              {renderComment(root, false)}
              {(repliesByParent.get(root.id) ?? []).map((reply) => (
                <div key={reply.id} className="ml-5">
                  {renderComment(reply, true)}
                </div>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
