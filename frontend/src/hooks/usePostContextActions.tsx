/**
 * 帖子列表的右键动作：点赞 / 收藏 / 举报。
 *
 * 菜单本体归 StationMenu，这里只管三件事：右键落在哪条帖子上、调哪个真实接口、
 * 把结果写回本地覆盖表（不等重新拉列表，也不假装成功）。
 *
 * 举报要点开面板写说明，菜单里塞不下输入框，所以这里只负责跳到详情页并带 `?report=1`，
 * 详情页自己把面板展开。
 */

import { useEffect, useRef, useState } from 'react'
import { Bookmark, Flag, ThumbsUp } from 'lucide-react'
import { favoritePost, likePost, unfavoritePost, unlikePost } from '../api/modules/community'
import { useStationMenu } from '../components/context-menu/StationMenu'
import { ROUTES } from '../constants/routes'
import { useAuth } from './useAuth'
import type { CommunityPost } from '../pages/community/communityAdapters'

export type PostReactionOverride = {
  liked?: boolean
  likeCount?: number
  favorited?: boolean
}

export interface PostContextOptions {
  posts: CommunityPost[]
  navigate: (path: string) => void
  /** 操作结果往哪提示；页面自己有提示条就传进来 */
  onNotice: (text: string) => void
}

export function usePostContextActions({ posts, navigate, onNotice }: PostContextOptions) {
  const { register } = useStationMenu()
  const { isAuthenticated } = useAuth()
  const [reactions, setReactions] = useState<Record<string, PostReactionOverride>>({})

  // resolver 里一律读 ref：否则每点一次赞、列表一变就要重注册一遍
  const postsRef = useRef(posts)
  postsRef.current = posts
  const reactionsRef = useRef(reactions)
  reactionsRef.current = reactions
  const noticeRef = useRef(onNotice)
  noticeRef.current = onNotice
  const navigateRef = useRef(navigate)
  navigateRef.current = navigate

  useEffect(() => {
    const toggleLike = async (post: CommunityPost) => {
      const current = reactionsRef.current[post.postId]
      const liked = current?.liked ?? post.likedByMe ?? false
      try {
        const result = (liked ? await unlikePost(post.postId) : await likePost(post.postId)) as
          | { likeCount?: unknown }
          | null
        const likeCount = result && typeof result.likeCount === 'number' ? result.likeCount : undefined
        setReactions((prev) => ({
          ...prev,
          [post.postId]: { ...prev[post.postId], liked: !liked, likeCount },
        }))
        noticeRef.current(liked ? '已取消点赞' : '已点赞')
      } catch (e) {
        noticeRef.current(e instanceof Error ? e.message : '操作失败，请稍后重试。')
      }
    }

    const toggleFavorite = async (post: CommunityPost) => {
      const favorited = reactionsRef.current[post.postId]?.favorited === true
      try {
        await (favorited ? unfavoritePost(post.postId) : favoritePost(post.postId))
        setReactions((prev) => ({
          ...prev,
          [post.postId]: { ...prev[post.postId], favorited: !favorited },
        }))
        noticeRef.current(favorited ? '已取消收藏' : '已收藏')
      } catch (e) {
        noticeRef.current(e instanceof Error ? e.message : '操作失败，请稍后重试。')
      }
    }

    return register((event) => {
      const element = (event.target as HTMLElement | null)?.closest(
        '[data-post-id]',
      ) as HTMLElement | null
      const postId = element?.dataset.postId
      if (!postId) return null
      const post = postsRef.current.find((item) => item.postId === postId)
      if (!post) return null

      const override = reactionsRef.current[postId]
      const liked = override?.liked ?? post.likedByMe ?? false
      const favorited = override?.favorited === true
      const hint = (text: string) => (isAuthenticated ? undefined : text)

      return [
        { kind: 'group', label: post.title },
        {
          kind: 'item',
          label: liked ? '取消点赞' : '点赞',
          icon: <ThumbsUp size={14} />,
          disabled: !isAuthenticated,
          hint: hint('登录后才能点赞'),
          onSelect: () => toggleLike(post),
        },
        {
          kind: 'item',
          label: favorited ? '取消收藏' : '收藏',
          icon: <Bookmark size={14} />,
          disabled: !isAuthenticated,
          hint: hint('登录后才能收藏'),
          onSelect: () => toggleFavorite(post),
        },
        { kind: 'separator' },
        {
          kind: 'item',
          label: '举报',
          icon: <Flag size={14} />,
          danger: true,
          disabled: !isAuthenticated,
          hint: hint('登录后才能举报'),
          onSelect: () => navigateRef.current(`${ROUTES.POST.replace(':postId', postId)}?report=1`),
        },
      ]
    })
  }, [register, isAuthenticated])

  const likeCountOf = (post: CommunityPost) => {
    const value = reactions[post.postId]?.likeCount
    return typeof value === 'number' ? value : post.likeCount
  }
  const isFavorited = (post: CommunityPost) => reactions[post.postId]?.favorited === true

  return { reactions, likeCountOf, isFavorited }
}
