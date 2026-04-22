'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import type { Notification, Profile } from '@/lib/types'

function timeAgo(dateStr: string): string {
  const diff = Date.now() - new Date(dateStr).getTime()
  const mins = Math.floor(diff / 60000)
  if (mins < 1) return 'agora'
  if (mins < 60) return `${mins}m`
  const hrs = Math.floor(mins / 60)
  if (hrs < 24) return `${hrs}h`
  return `${Math.floor(hrs / 24)}d`
}

function notificationLabel(n: Notification): string {
  switch (n.type) {
    case 'collab_request':
      return `${n.data.sender_name ?? 'Alguém'} quer colaborar em "${n.data.project_title ?? 'seu projeto'}"`
    case 'collab_accepted':
      return `Sua proposta em "${n.data.project_title ?? 'projeto'}" foi aceita!`
    case 'collab_rejected':
      return `Sua proposta em "${n.data.project_title ?? 'projeto'}" não foi aceita.`
    case 'new_message':
      return `${n.data.sender_name ?? 'Alguém'} te enviou uma mensagem`
    default:
      return 'Nova notificação'
  }
}

function notificationIcon(type: Notification['type']): string {
  switch (type) {
    case 'collab_request': return '🎸'
    case 'collab_accepted': return '✅'
    case 'collab_rejected': return '❌'
    case 'new_message': return '💬'
  }
}

export default function NotificationBell() {
  const [profile, setProfile] = useState<Profile | null>(null)
  const [notifications, setNotifications] = useState<Notification[]>([])
  const [unreadCount, setUnreadCount] = useState(0)
  const [isOpen, setIsOpen] = useState(false)
  const dropdownRef = useRef<HTMLDivElement>(null)
  const router = useRouter()
  const supabase = createClient()

  useEffect(() => {
    const init = async () => {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return

      const { data: profileData } = await supabase
        .from('profiles')
        .select('*')
        .eq('user_id', user.id)
        .single()

      if (!profileData) return
      setProfile(profileData)

      const { data } = await supabase
        .from('notifications')
        .select('*')
        .eq('user_id', profileData.id)
        .order('created_at', { ascending: false })
        .limit(20)

      if (data) {
        setNotifications(data as Notification[])
        setUnreadCount(data.filter((n: Notification) => !n.read).length)
      }
    }
    init()
  }, [])

  useEffect(() => {
    if (!profile) return

    const channel = supabase
      .channel(`notifications:${profile.id}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'notifications',
          filter: `user_id=eq.${profile.id}`,
        },
        (payload) => {
          setNotifications((prev) => [payload.new as Notification, ...prev])
          setUnreadCount((c) => c + 1)
        }
      )
      .subscribe()

    return () => { supabase.removeChannel(channel) }
  }, [profile])

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setIsOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  const handleMarkAllRead = async () => {
    if (!profile) return
    await supabase
      .from('notifications')
      .update({ read: true })
      .eq('user_id', profile.id)
      .eq('read', false)
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })))
    setUnreadCount(0)
  }

  const handleNotificationClick = async (n: Notification) => {
    await supabase.from('notifications').update({ read: true }).eq('id', n.id)
    setNotifications((prev) => prev.map((x) => x.id === n.id ? { ...x, read: true } : x))
    setUnreadCount((c) => Math.max(0, c - (n.read ? 0 : 1)))
    setIsOpen(false)

    if (n.type === 'new_message' && n.data.sender_id) {
      router.push(`/chat/${n.data.sender_id}`)
    } else if (n.data.project_id) {
      router.push(`/collab/${n.data.project_id}`)
    }
  }

  if (!profile) return null

  return (
    <div className="relative" ref={dropdownRef}>
      <button
        onClick={() => setIsOpen((o) => !o)}
        className="relative p-2 hover:bg-card rounded-lg transition"
        aria-label="Notificações"
      >
        <span className="text-lg leading-none">🔔</span>
        {unreadCount > 0 && (
          <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] bg-red rounded-full text-xs text-white flex items-center justify-center px-1 font-bold">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {isOpen && (
        <div className="absolute right-0 top-full mt-2 w-80 card shadow-xl z-50 max-h-96 flex flex-col">
          <div className="flex items-center justify-between px-4 py-3 border-b border-border flex-shrink-0">
            <span className="font-semibold text-sm">Notificações</span>
            {unreadCount > 0 && (
              <button
                onClick={handleMarkAllRead}
                className="text-xs text-muted hover:text-white transition"
              >
                Marcar tudo como lido
              </button>
            )}
          </div>

          <div className="overflow-y-auto flex-1">
            {notifications.length === 0 ? (
              <p className="text-sm text-muted text-center py-6">Sem notificações</p>
            ) : (
              notifications.map((n) => (
                <button
                  key={n.id}
                  onClick={() => handleNotificationClick(n)}
                  className={`w-full text-left flex items-start gap-3 px-4 py-3 hover:bg-dark transition border-b border-border last:border-0 ${
                    !n.read ? 'bg-dark/50' : ''
                  }`}
                >
                  <span className="text-base flex-shrink-0 mt-0.5">{notificationIcon(n.type)}</span>
                  <div className="flex-1 min-w-0">
                    <p className={`text-sm leading-snug ${!n.read ? 'text-white font-medium' : 'text-muted'}`}>
                      {notificationLabel(n)}
                    </p>
                    <p className="text-xs text-muted mt-0.5">{timeAgo(n.created_at)}</p>
                  </div>
                  {!n.read && (
                    <span className="w-2 h-2 rounded-full bg-red flex-shrink-0 mt-1.5" />
                  )}
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  )
}
