import { neon } from "@neondatabase/serverless"

if (!process.env.DATABASE_URL) {
  throw new Error(
    "DATABASE_URL is not set. 로컬에서 실행 중이라면 프로젝트 루트에 .env.local 파일을 만들고 " +
      'DATABASE_URL="<Neon 연결 문자열>" 을 추가한 뒤 개발 서버를 다시 시작하세요.',
  )
}

export const sql = neon(process.env.DATABASE_URL)

export type Post = {
  id: number
  author_name: string
  title: string
  body: string
  image: string
  created_at: string
}

export type Comment = {
  id: number
  post_id: number
  parent_id: number | null
  body: string
  likes: number
  created_at: string
}
