"use client"

import type React from "react"

import { useEffect, useState, useTransition } from "react"
import Image from "next/image"
import {
  Play,
  Captions,
  ChevronUp,
  ChevronRight,
  HandHeart,
  Loader2,
  CheckCircle,
  Gift,
  RefreshCw,
  Send,
  MessageSquareDashed,
  X,
  Pencil,
  ImagePlus,
  Trash2,
  ShieldCheck,
} from "lucide-react"
import { createPost, getPosts, joinMovement, verifyAdmin, deletePost } from "@/app/actions"
import type { Post } from "@/lib/db"
import { safeGet, safeSet, safeRemove } from "@/lib/safe-storage"
import { CommentsSection } from "@/components/comments-section"

const YOUTUBE_URL = "https://www.youtube.com/@Free-y2b"
const JOINED_KEY = "equality_movement_joined"
const NICKNAME_KEY = "equality_movement_nickname"
const ADMIN_KEY_STORAGE = "equality_movement_admin_key"
const POST_LOG_KEY = "equality_movement_post_log"
const MAX_POSTS_PER_DAY = 3

// Returns today's date as YYYY-MM-DD in the user's local time.
function todayStr(): string {
  const d = new Date()
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`
}

// How many posts this browser has made today (localStorage-based).
function getTodayPostCount(): number {
  try {
    const raw = safeGet(POST_LOG_KEY)
    if (!raw) return 0
    const parsed = JSON.parse(raw) as { date: string; count: number }
    return parsed.date === todayStr() ? parsed.count : 0
  } catch {
    return 0
  }
}

function bumpTodayPostCount(): void {
  const next = getTodayPostCount() + 1
  safeSet(POST_LOG_KEY, JSON.stringify({ date: todayStr(), count: next }))
}

// Read an uploaded image file, downscale it on a canvas, and return a
// compact JPEG data URL so it can be stored directly in the database.
async function fileToResizedDataUrl(file: File, maxSize = 1200): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = () => reject(new Error("파일을 읽지 못했습니다."))
    reader.readAsDataURL(file)
  })

  const img = document.createElement("img")
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve()
    img.onerror = () => reject(new Error("이미지를 불러오지 못했습니다."))
    img.src = dataUrl
  })

  let { width, height } = img
  if (width > maxSize || height > maxSize) {
    const ratio = Math.min(maxSize / width, maxSize / height)
    width = Math.round(width * ratio)
    height = Math.round(height * ratio)
  }

  const canvas = document.createElement("canvas")
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext("2d")
  if (!ctx) return dataUrl
  ctx.drawImage(img, 0, 0, width, height)
  return canvas.toDataURL("image/jpeg", 0.82)
}

const RULES = [
  {
    title: "소외된 사람들을 도와주세요",
    desc: "혼자 밥 먹는 사람, 혹은 힘들어하는 듯한 사람들을 도와주세요. 말을 걸거나 무언가를 같이 가주는 것도 도움이 됩니다.",
  },
  {
    title: "다른 사람들을 차별하지 마세요",
    desc: "나와 조금 다르거나 조금 다르게 태어난 사람들을 차별하지 마세요. 우리와 똑같이, 모두 똑같이 대해주세요. 물론 일부러 나쁜 짓을 하거나 나쁜 사람은 알아서 판단해서 걸러야 합니다.",
  },
  {
    title: "이 운동을 널리 알려주세요",
    desc: "이 운동은 더 많은 사람들이 알아야 합니다. 주변 사람들에게 널리 알려주세요.",
  },
  {
    title: "소외된 친구와 친구가 되어주세요",
    desc: "1번과는 엄연히 다른 문제입니다. 잠깐 도와주는 것보다는 이렇게 친구가 되어주는 것이 좋습니다.",
  },
  {
    title: "꾸준히 함께해요",
    desc: "한 번의 관심으로 끝내지 않고, 평등한 세상을 위해 꾸준히 함께 걷습니다.",
  },
]

const TRANSCRIPT = `안녕하세요.

일단은 제가 하고 싶은 말은 이겁니다. 세상은 평등하지 않습니다.

다들 평등하다 하지만, 학교 혹은 다른 장소에 은근슬쩍 계급이 있습니다. 아무런 이유 없이 왕따 당하는 사람도 있습니다.

제가 말하는 건 이겁니다. 그런 사람들을 도와야 한다는 겁니다. 바로 밑에 있는 참여하기 버튼을 누르면 여러분들도 참여되는 겁니다.

또 하나 평등하지 않은 게 있습니다. 바로 돈입니다.

우리는 모두 똑같은 기회를 가지고 태어나야 합니다. 제가 말하는 건 부자들을 끌어내려서 평등하게 해야 된다는 게 아니라, 밑바닥에 있는 사람들을 조금 위로 올려야 한다는 겁니다. 기회도 주고요.

지금 바로 기부 안내에 돈을 보내시면 됩니다. 돈을 보내셨으면 제가 어떻게 활동하는지를 보려면 유튜브(밑에 링크)로 오시면 됩니다.

밑에 있는 룰을 잘 보신 다음에 참여하기 버튼을 눌러주세요. 밑에 블로그에서 자신이 어떻게 활동했는지를 볼 수 있습니다.`

// Convert a UTC instant to its Asia/Seoul (UTC+9) calendar parts.
// Done manually so the output is identical on the server and the client,
// regardless of the runtime's timezone or ICU locale data.
function seoulParts(iso: string) {
  const kst = new Date(new Date(iso).getTime() + 9 * 60 * 60 * 1000)
  return {
    year: kst.getUTCFullYear(),
    month: kst.getUTCMonth() + 1,
    day: kst.getUTCDate(),
    hour: kst.getUTCHours(),
    minute: kst.getUTCMinutes(),
  }
}

function formatDate(iso: string) {
  const { year, month, day } = seoulParts(iso)
  return `${year}년 ${month}월 ${day}일`
}

function formatListDate(iso: string) {
  const { month, day, hour, minute } = seoulParts(iso)
  const period = hour < 12 ? "오전" : "오후"
  const h12 = hour % 12 === 0 ? 12 : hour % 12
  const mm = String(minute).padStart(2, "0")
  return `${month}월 ${day}일 ${period} ${h12}:${mm}`
}

export function EqualityMovement({
  initialCount,
  initialPosts,
  initialJoined,
}: {
  initialCount: number
  initialPosts: Post[]
  initialJoined: boolean
}) {
  const [count, setCount] = useState(initialCount)
  const [posts, setPosts] = useState<Post[]>(initialPosts)

  const [transcriptOpen, setTranscriptOpen] = useState(false)

  const [joined, setJoined] = useState(initialJoined)
  const [isJoining, setIsJoining] = useState(false)
  const [joinMessage, setJoinMessage] = useState<{ text: string; tone: "ok" | "error" } | null>(
    initialJoined ? { text: "이미 참여하셨습니다. 감사합니다!", tone: "ok" } : null,
  )

  const [composeOpen, setComposeOpen] = useState(false)
  const [title, setTitle] = useState("")
  const [body, setBody] = useState("")
  const [imageData, setImageData] = useState<string | null>(null)
  const [imageError, setImageError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  // Nickname: chosen once on first post, then fixed for future posts.
  const [nickname, setNickname] = useState<string | null>(null)
  const [nicknameInput, setNicknameInput] = useState("")

  const [isRefreshing, startRefresh] = useTransition()
  const [modalPost, setModalPost] = useState<Post | null>(null)

  // Posts made by this browser today (for the 3-per-day limit).
  const [todayCount, setTodayCount] = useState(0)

  // Admin: unlocked only on the owner's own machine by entering the secret key.
  const [adminKey, setAdminKey] = useState<string | null>(null)
  const [adminPromptOpen, setAdminPromptOpen] = useState(false)
  const [adminKeyInput, setAdminKeyInput] = useState("")
  const [adminError, setAdminError] = useState<string | null>(null)
  const [deletingId, setDeletingId] = useState<number | null>(null)

  // The join guard lives in localStorage: cross-site preview iframes block
  // server cookies, so this is what reliably survives a refresh.
  useEffect(() => {
    if (safeGet(JOINED_KEY) === "1") {
      setJoined(true)
      setJoinMessage({ text: "이미 참여하셨습니다. 감사합니다!", tone: "ok" })
    }
    const savedNickname = safeGet(NICKNAME_KEY)
    if (savedNickname) setNickname(savedNickname)

    setTodayCount(getTodayPostCount())

    // Re-verify any stored admin key against the server on load, so a stale or
    // wrong key never leaves delete buttons showing.
    const storedKey = safeGet(ADMIN_KEY_STORAGE)
    if (storedKey) {
      verifyAdmin(storedKey).then((res) => {
        if (res.ok) setAdminKey(storedKey)
        else safeRemove(ADMIN_KEY_STORAGE)
      })
    }
  }, [])

  async function handleJoin() {
    if (isJoining || joined) return
    setIsJoining(true)
    setJoinMessage(null)
    try {
      const result = await joinMovement()
      if (result.ok) {
        setCount(result.count)
        setJoined(true)
        safeSet(JOINED_KEY, "1")
        setJoinMessage({ text: "참여해 주셔서 감사합니다!", tone: "ok" })
      } else {
        setCount(result.count)
        // The server rejected because this browser already joined.
        setJoined(true)
        safeSet(JOINED_KEY, "1")
        setJoinMessage({ text: result.message ?? "참여 처리에 실패했어요. 다시 시도해 주세요.", tone: "error" })
      }
    } catch {
      setJoinMessage({ text: "문제가 발생했어요. 다시 시도해 주세요.", tone: "error" })
    } finally {
      setIsJoining(false)
    }
  }

  function openCompose() {
    if (getTodayPostCount() >= MAX_POSTS_PER_DAY) {
      alert(`블로그는 하루에 ${MAX_POSTS_PER_DAY}개까지만 올릴 수 있어요. 내일 다시 시도해 주세요.`)
      return
    }
    setTitle("")
    setBody("")
    setImageData(null)
    setImageError(null)
    setNicknameInput("")
    setComposeOpen(true)
  }

  // Set the nickname once; afterwards it is fixed and reused for every post.
  function handleSetNickname(event: React.FormEvent) {
    event.preventDefault()
    const name = nicknameInput.trim()
    if (!name) return
    setNickname(name)
    safeSet(NICKNAME_KEY, name)
  }

  async function handleImageChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    if (!file) return
    if (!file.type.startsWith("image/")) {
      setImageError("이미지 파일만 첨부할 수 있어요.")
      return
    }
    setImageError(null)
    try {
      const resized = await fileToResizedDataUrl(file)
      setImageData(resized)
    } catch {
      setImageError("이미지를 불러오지 못했어요. 다른 파일을 선택해 주세요.")
    }
  }

  async function handleBlogSubmit(event: React.FormEvent) {
    event.preventDefault()
    if (!title.trim() || !body.trim()) return
    setSubmitting(true)
    try {
      const result = await createPost({
        author: nickname ?? "익명",
        title,
        body,
        image: imageData ?? "",
      })
      if (result.ok) {
        bumpTodayPostCount()
        setTodayCount(getTodayPostCount())
        setComposeOpen(false)
        setTitle("")
        setBody("")
        setImageData(null)
        const fresh = await getPosts()
        setPosts(fresh)
      } else {
        alert(result.message ?? "블로그 작성에 실패했습니다. 다시 시도해 주세요.")
      }
    } catch {
      alert("문제가 발생했어요. 다시 시도해 주세요.")
    } finally {
      setSubmitting(false)
    }
  }

  function handleRefresh() {
    startRefresh(async () => {
      const fresh = await getPosts()
      setPosts(fresh)
      const { getParticipantCount } = await import("@/app/actions")
      setCount(await getParticipantCount())
    })
  }

  async function handleAdminSubmit(event: React.FormEvent) {
    event.preventDefault()
    const key = adminKeyInput.trim()
    if (!key) return
    setAdminError(null)
    const res = await verifyAdmin(key)
    if (res.ok) {
      setAdminKey(key)
      safeSet(ADMIN_KEY_STORAGE, key)
      setAdminPromptOpen(false)
      setAdminKeyInput("")
    } else {
      setAdminError(res.message ?? "관리자 키가 올바르지 않아요.")
    }
  }

  function handleAdminLogout() {
    setAdminKey(null)
    safeRemove(ADMIN_KEY_STORAGE)
  }

  async function handleDeletePost(id: number) {
    if (!adminKey) return
    if (!confirm("이 블로그 글을 삭제할까요? 되돌릴 수 없어요.")) return
    setDeletingId(id)
    try {
      const res = await deletePost(id, adminKey)
      if (res.ok) {
        if (modalPost?.id === id) setModalPost(null)
        const fresh = await getPosts()
        setPosts(fresh)
      } else {
        alert(res.message ?? "삭제에 실패했어요.")
      }
    } catch {
      alert("문제가 발생했어요. 다시 시도해 주세요.")
    } finally {
      setDeletingId(null)
    }
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* Header */}
      <header className="w-full border-b border-border">
        <div className="mx-auto flex max-w-5xl items-center gap-4 px-6 py-5">
          <div className="relative size-14 shrink-0">
            <Image
              src="/images/logo.png"
              alt="평등운동 로고"
              fill
              className="object-contain"
              priority
            />
          </div>
          <h1 className="font-serif text-2xl font-black tracking-tight">평등운동</h1>
        </div>
      </header>

      <main className="w-full">
        {/* Hero / Video */}
        <section className="mx-auto max-w-3xl px-6 pt-14 pb-10 text-center">
          <h2 className="text-balance font-serif text-4xl font-black leading-tight md:text-5xl">
            세상은 평등하지 않습니다
          </h2>
          <p className="mx-auto mt-4 max-w-xl text-pretty leading-relaxed text-muted-foreground">
            다들 평등하다고 말하지만, 은근슬쩍 계급이 있습니다. 우리는 밑바닥에 있는 사람들을 조금 위로 올리려 합니다.
          </p>
          <a
            href={YOUTUBE_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="group relative mt-10 block aspect-video overflow-hidden rounded-2xl border border-border bg-muted"
          >
            <Image
              src="/images/video-thumb.png"
              alt="평등운동 소개 영상"
              fill
              className="object-cover opacity-90 transition group-hover:opacity-100"
            />
            <span className="absolute inset-0 flex items-center justify-center">
              <span className="flex size-20 items-center justify-center rounded-full bg-card text-foreground shadow-xl transition group-hover:scale-105">
                <Play className="size-8 translate-x-0.5 fill-current" />
              </span>
            </span>
            <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/60 to-transparent px-4 py-3 text-left text-sm text-white">
              평등운동 소개 영상 보기
            </span>
          </a>
        </section>

        {/* Transcript toggle */}
        <section className="mx-auto max-w-3xl px-6 pb-6">
          <div className="flex justify-center">
            {transcriptOpen ? (
              <button
                type="button"
                onClick={() => setTranscriptOpen(false)}
                className="inline-flex items-center gap-2 rounded-lg border border-border px-4 py-2 transition hover:bg-secondary"
              >
                <ChevronUp className="size-[18px]" />
                <span>내용 접기</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setTranscriptOpen(true)}
                className="inline-flex items-center gap-2 rounded-lg border border-border px-4 py-2 transition hover:bg-secondary"
              >
                <Captions className="size-[18px]" />
                <span>영상 자막 보기</span>
              </button>
            )}
          </div>
          <div
            className="overflow-hidden transition-all duration-500"
            style={{ maxHeight: transcriptOpen ? "4000px" : "0px" }}
          >
            <div className="mt-4 rounded-2xl border border-border bg-card p-6 md:p-8">
              <p className="whitespace-pre-line leading-relaxed text-card-foreground">{TRANSCRIPT}</p>
            </div>
          </div>
        </section>

        {/* Rules */}
        <section className="mx-auto max-w-3xl px-6 pt-10 pb-6">
          <h3 className="mb-8 text-center font-serif text-2xl font-black">함께 지켜요</h3>
          <div className="flex flex-col gap-4">
            {RULES.map((rule, idx) => (
              <article key={rule.title} className="flex gap-4 rounded-2xl border border-border bg-card p-6">
                <span className="shrink-0 font-serif text-3xl font-black leading-none text-primary">{idx + 1}</span>
                <div>
                  <h4 className="mb-1 font-semibold text-card-foreground">{rule.title}</h4>
                  <p className="leading-relaxed text-muted-foreground">{rule.desc}</p>
                </div>
              </article>
            ))}
          </div>
          <p className="mt-6 text-center text-sm text-muted-foreground">
            거창하지 않아도 괜찮아요. 마음을 함께하는 것만으로 시작입니다.
          </p>
        </section>

        {/* Join */}
        <section className="mx-auto max-w-3xl px-6 pt-12 pb-10 text-center">
          <h3 className="mb-6 font-serif text-2xl font-black">지금 함께해요</h3>
          <div className="flex flex-col items-center gap-5">
            <button
              type="button"
              onClick={handleJoin}
              disabled={isJoining || joined}
              className="flex size-40 flex-col items-center justify-center gap-1 rounded-full bg-primary font-semibold text-primary-foreground shadow-2xl transition duration-200 hover:scale-[1.04] active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-75"
            >
              {isJoining ? (
                <Loader2 className="size-9 animate-spin" />
              ) : joined ? (
                <span className="flex flex-col items-center gap-1">
                  <CheckCircle className="size-9" />
                  <span>참여 완료</span>
                </span>
              ) : (
                <span className="flex flex-col items-center gap-1">
                  <HandHeart className="size-9" />
                  <span>참여하기</span>
                </span>
              )}
            </button>
            <div className="inline-flex items-center gap-2 rounded-full border border-border bg-secondary px-4 py-2">
              <span className="size-3 rounded-full bg-green-500 shadow-[0_0_10px_2px_rgba(34,197,94,0.4)]" />
              <span className="text-lg font-bold text-secondary-foreground">{count.toLocaleString("ko-KR")}명</span>
            </div>
            <p className="max-w-md text-sm text-muted-foreground">
              지금까지 이만큼의 사람들이 평등운동에 함께하고 있어요.
            </p>
            <p className="max-w-md text-sm font-medium text-card-foreground">
              이 버튼을 누르면 위 규칙들을 되도록이면 죽을 때까지 지키셔야 합니다.
            </p>
            <p
              role="status"
              aria-live="polite"
              className={`min-h-[1.25rem] text-sm font-medium ${
                joinMessage?.tone === "error" ? "text-destructive" : "text-green-600"
              }`}
            >
              {joinMessage?.text ?? ""}
            </p>
          </div>
        </section>

        {/* Donation */}
        <section className="mx-auto max-w-3xl px-6 pb-10">
          <div className="rounded-2xl border border-border bg-card p-6 md:p-8">
            <h3 className="mb-3 flex items-center gap-2 font-serif text-xl font-bold text-card-foreground">
              <Gift className="size-[22px] text-primary" />
              <span>후원으로 함께하기</span>
            </h3>
            <p className="leading-relaxed text-muted-foreground">
              평등운동은 여러분의 관심과 후원으로 이어집니다. 후원해 주시면 정말 감사��겠습니다.
            </p>

            <div className="mt-4 rounded-xl border border-border bg-secondary p-4">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">토스뱅크 가상계좌</p>
              <p className="mt-1 select-all font-mono text-lg font-bold text-card-foreground">1908 9258 3013</p>
            </div>

            <div className="mt-4 rounded-xl border border-border bg-background p-4">
              <p className="font-semibold text-card-foreground">혹시 지금 많이 힘드신가요?</p>
              <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                혼자 견디지 마세요. 아래에서 도움을 받을 수 있어요.
              </p>
              <div className="mt-3 flex flex-col gap-2">
                <a
                  href="https://difficult-eight.vercel.app/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex w-fit items-center gap-1.5 font-medium text-primary underline underline-offset-4 transition hover:opacity-80"
                >
                  힘든 사람들의 모임 사이트 바로가기
                </a>
                <p className="text-sm text-muted-foreground">
                  자살예방 상담전화{" "}
                  <a href="tel:109" className="font-bold text-card-foreground underline underline-offset-4">
                    109
                  </a>
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* YouTube link */}
        <section className="mx-auto max-w-3xl px-6 pb-12 text-center">
          <a
            href={YOUTUBE_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 rounded-full bg-[#FF0000] px-6 py-3 font-semibold text-white transition hover:bg-[#d60000]"
          >
            <Play className="size-[22px] fill-current" />
            <span>유튜브 채널 방문하기</span>
          </a>
        </section>

        {/* Blog & Shared Feed */}
        <section className="mx-auto max-w-3xl px-6 pb-20">
          <div className="border-t border-border pt-12">
            <div className="mb-8 flex flex-col justify-between gap-4 md:flex-row md:items-end">
              <div>
                <h3 className="font-serif text-2xl font-black">함께 나누는 이야기</h3>
                <p className="mt-1 text-sm text-muted-foreground">
                  참여자들이 남긴 소통글을 함께 읽어보세요. 작성 후 3일이 지나면 자동으로 사라집니다.
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  블로그는 하루에 {MAX_POSTS_PER_DAY}개까지 올릴 수 있어요 (오늘 {todayCount}/{MAX_POSTS_PER_DAY}).
                  {adminKey ? " · 관리자 모드" : ""}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={openCompose}
                  disabled={todayCount >= MAX_POSTS_PER_DAY}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground shadow transition hover:opacity-95 active:scale-95 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Pencil className="size-4" />
                  <span>글쓰기</span>
                </button>
                <button
                  type="button"
                  onClick={handleRefresh}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-border px-4 py-2 text-sm text-primary transition hover:bg-secondary active:scale-95"
                >
                  <RefreshCw className={`size-4 ${isRefreshing ? "animate-spin" : ""}`} />
                  <span>새로고침</span>
                </button>
                {adminKey ? (
                  <button
                    type="button"
                    onClick={handleAdminLogout}
                    title="관리자 모드 끄기"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-primary px-4 py-2 text-sm font-semibold text-primary transition hover:bg-secondary active:scale-95"
                  >
                    <ShieldCheck className="size-4" />
                    <span>관리자</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setAdminError(null)
                      setAdminKeyInput("")
                      setAdminPromptOpen(true)
                    }}
                    title="관리자 로그인"
                    className="inline-flex items-center justify-center rounded-lg border border-border p-2 text-muted-foreground transition hover:bg-secondary active:scale-95"
                    aria-label="관리자 로그인"
                  >
                    <ShieldCheck className="size-4" />
                  </button>
                )}
              </div>
            </div>

            {/* Blog Post List */}
            <div className="flex flex-col gap-4">
              {posts.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-border bg-secondary py-12 text-center text-sm text-muted-foreground">
                  <MessageSquareDashed className="mx-auto mb-2 size-9 opacity-60" />
                  <span>아직 등록된 블로그 글이 없습니다. 첫 글을 올려보세요!</span>
                </div>
              ) : (
                posts.map((post) => (
                  <div
                    key={post.id}
                    className="group relative flex items-stretch overflow-hidden rounded-2xl border border-border bg-card transition hover:border-primary/40 hover:shadow-md"
                  >
                    <button
                      type="button"
                      onClick={() => setModalPost(post)}
                      className="flex flex-1 items-start gap-4 p-4 text-left md:p-5"
                    >
                      {post.image ? (
                        <div className="relative size-16 shrink-0 overflow-hidden rounded-xl border border-border bg-muted md:size-20">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={post.image || "/placeholder.svg"}
                            alt="썸네일"
                            className="absolute inset-0 size-full object-cover"
                          />
                        </div>
                      ) : null}
                      <div className="min-w-0 flex-1">
                        <div className="mb-1.5 flex items-center gap-2 text-xs font-semibold text-muted-foreground">
                          <span className="max-w-[120px] truncate text-primary">{post.author_name}</span>
                          <span>•</span>
                          <span>{formatListDate(post.created_at)}</span>
                        </div>
                        <h5 className="mb-1 truncate text-base font-bold text-card-foreground">{post.title}</h5>
                        <p className="line-clamp-2 text-sm leading-relaxed text-muted-foreground">{post.body}</p>
                      </div>
                      <div className="self-center pl-1 text-muted-foreground/50 transition group-hover:text-primary">
                        <ChevronRight className="size-5" />
                      </div>
                    </button>
                    {adminKey ? (
                      <button
                        type="button"
                        onClick={() => handleDeletePost(post.id)}
                        disabled={deletingId === post.id}
                        title="글 삭제 (관리자)"
                        aria-label="글 삭제"
                        className="flex shrink-0 items-center justify-center border-l border-border px-4 text-destructive transition hover:bg-destructive/10 disabled:opacity-50"
                      >
                        {deletingId === post.id ? (
                          <Loader2 className="size-5 animate-spin" />
                        ) : (
                          <Trash2 className="size-5" />
                        )}
                      </button>
                    ) : null}
                  </div>
                ))
              )}
            </div>
          </div>
        </section>
      </main>

      <footer className="w-full border-t border-border">
        <p className="px-6 py-8 text-center text-sm text-muted-foreground">
          평등운동 · 함께 만드는 평등한 세상
        </p>
      </footer>

      {/* Admin Login Modal */}
      {adminPromptOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
          onClick={() => setAdminPromptOpen(false)}
        >
          <div
            className="relative w-full max-w-sm rounded-2xl bg-card p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setAdminPromptOpen(false)}
              aria-label="닫기"
              className="absolute right-4 top-4 text-muted-foreground transition hover:text-foreground"
            >
              <X className="size-5" />
            </button>
            <h4 className="mb-1 flex items-center gap-2 font-serif text-xl font-black text-card-foreground">
              <ShieldCheck className="size-5 text-primary" />
              관리자 로그인
            </h4>
            <p className="mb-4 text-sm text-muted-foreground">
              관리자 키를 입력하면 이 브라우저에서 블로그 글을 삭제할 수 있어요.
            </p>
            <form onSubmit={handleAdminSubmit} className="flex flex-col gap-3">
              <input
                type="password"
                value={adminKeyInput}
                onChange={(e) => setAdminKeyInput(e.target.value)}
                placeholder="관리자 키"
                autoFocus
                className="w-full rounded-lg border border-border bg-background px-4 py-2.5 text-foreground transition placeholder:text-muted-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
              />
              {adminError ? <p className="text-sm font-medium text-destructive">{adminError}</p> : null}
              <button
                type="submit"
                className="rounded-lg bg-primary px-6 py-2.5 font-semibold text-primary-foreground shadow transition hover:opacity-95"
              >
                로그인
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Blog Compose Modal */}
      {composeOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
          onClick={() => !submitting && setComposeOpen(false)}
        >
          <div
            className="relative flex max-h-[90vh] w-full max-w-lg flex-col overflow-y-auto rounded-2xl bg-card p-6 shadow-2xl md:p-8"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setComposeOpen(false)}
              disabled={submitting}
              className="absolute right-4 top-4 flex size-9 items-center justify-center rounded-full bg-black/5 text-foreground transition hover:bg-black/10 disabled:opacity-50"
              aria-label="닫기"
            >
              <X className="size-[18px]" />
            </button>
            <h4 className="mb-5 font-serif text-xl font-black text-card-foreground">글쓰기</h4>

            {!nickname ? (
              /* First time: choose a nickname. Once set, it is fixed. */
              <form onSubmit={handleSetNickname} className="flex flex-col gap-4">
                <div>
                  <label
                    htmlFor="nickname-input"
                    className="mb-1 block text-xs font-semibold uppercase tracking-wider text-muted-foreground"
                  >
                    닉네임 설정
                  </label>
                  <input
                    type="text"
                    id="nickname-input"
                    required
                    maxLength={20}
                    value={nicknameInput}
                    onChange={(e) => setNicknameInput(e.target.value)}
                    placeholder="사용할 닉네임을 입력하세요"
                    className="w-full rounded-lg border border-border bg-background px-4 py-2.5 text-foreground transition placeholder:text-muted-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                  />
                  <p className="mt-1.5 text-sm text-muted-foreground">
                    닉네임은 한 번 정하면 변경할 수 없어요.
                  </p>
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setComposeOpen(false)}
                    className="rounded-lg border border-border px-5 py-2.5 font-semibold text-foreground transition hover:bg-secondary"
                  >
                    취소
                  </button>
                  <button
                    type="submit"
                    className="rounded-lg bg-primary px-6 py-2.5 font-semibold text-primary-foreground shadow transition hover:opacity-95"
                  >
                    닉네임 정하기
                  </button>
                </div>
              </form>
            ) : (
            <form onSubmit={handleBlogSubmit} className="flex flex-col gap-4">
              <div className="flex items-center gap-2 rounded-lg bg-secondary px-4 py-2.5 text-sm">
                <span className="font-semibold text-muted-foreground">닉네임</span>
                <span className="font-bold text-primary">{nickname}</span>
              </div>
              <div>
                <label
                  htmlFor="blog-title"
                  className="mb-1 block text-xs font-semibold uppercase tracking-wider text-muted-foreground"
                >
                  제목
                </label>
                <input
                  type="text"
                  id="blog-title"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="제목을 입력하세요"
                  className="w-full rounded-lg border border-border bg-background px-4 py-2.5 text-foreground transition placeholder:text-muted-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                />
              </div>
              <div>
                <label
                  htmlFor="blog-body"
                  className="mb-1 block text-xs font-semibold uppercase tracking-wider text-muted-foreground"
                >
                  내용
                </label>
                <textarea
                  id="blog-body"
                  required
                  rows={5}
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  placeholder="함께 나누고 싶은 이야기를 적어보세요..."
                  className="w-full resize-none rounded-lg border border-border bg-background px-4 py-2.5 text-foreground transition placeholder:text-muted-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  사진 첨부 (선택)
                </label>
                {imageData ? (
                  <div className="relative overflow-hidden rounded-xl border border-border">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={imageData} alt="첨부한 사진 미리보기" className="max-h-64 w-full object-cover" />
                    <button
                      type="button"
                      onClick={() => setImageData(null)}
                      className="absolute right-2 top-2 flex size-8 items-center justify-center rounded-full bg-black/60 text-white transition hover:bg-black/80"
                      aria-label="사진 제거"
                    >
                      <X className="size-4" />
                    </button>
                  </div>
                ) : (
                  <label
                    htmlFor="blog-image"
                    className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-border bg-background px-4 py-8 text-center text-sm text-muted-foreground transition hover:border-primary/50 hover:bg-secondary"
                  >
                    <ImagePlus className="size-7 text-primary" />
                    <span>클릭해서 사진을 선택하세요 (PNG, JPG)</span>
                    <input
                      type="file"
                      id="blog-image"
                      accept="image/*"
                      className="sr-only"
                      onChange={handleImageChange}
                    />
                  </label>
                )}
                {imageError && <p className="mt-1.5 text-sm text-destructive">{imageError}</p>}
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setComposeOpen(false)}
                  disabled={submitting}
                  className="rounded-lg border border-border px-5 py-2.5 font-semibold text-foreground transition hover:bg-secondary disabled:opacity-60"
                >
                  취소
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex items-center gap-2 rounded-lg bg-primary px-6 py-2.5 font-semibold text-primary-foreground shadow transition hover:opacity-95 disabled:opacity-70"
                >
                  {submitting ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
                  <span>{submitting ? "등록 중..." : "등록하기"}</span>
                </button>
              </div>
            </form>
            )}
          </div>
        </div>
      )}

      {/* Blog Detail Modal */}
      {modalPost && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
          onClick={() => setModalPost(null)}
        >
          <div
            className="relative flex max-h-[90vh] w-full max-w-lg flex-col overflow-y-auto rounded-2xl bg-card shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setModalPost(null)}
              className="absolute right-4 top-4 flex size-9 items-center justify-center rounded-full bg-black/5 text-foreground transition hover:bg-black/10"
              aria-label="닫기"
            >
              <X className="size-[18px]" />
            </button>
            {modalPost.image ? (
              <div className="relative aspect-video w-full overflow-hidden bg-muted">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={modalPost.image || "/placeholder.svg"}
                  alt="블로그 이미지"
                  className="absolute inset-0 size-full object-cover"
                />
              </div>
            ) : null}
            <div className="flex-1 p-6 md:p-8">
              <div className="mb-2 flex items-center justify-between text-xs font-semibold text-muted-foreground">
                <span className="text-primary">작성자: {modalPost.author_name}</span>
                <span>{formatDate(modalPost.created_at)}</span>
              </div>
              <h4 className="mb-4 font-serif text-xl font-black leading-tight text-card-foreground">
                {modalPost.title}
              </h4>
              <p className="mb-6 whitespace-pre-line text-sm leading-relaxed text-muted-foreground md:text-base">
                {modalPost.body}
              </p>
              <CommentsSection postId={modalPost.id} />
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
