'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import type { Conversation, Message, Profile } from '@/lib/types'

function timeAgo(dateStr: string): string {
  const diff = Date.now() - new Date(dateStr).getTime()
  const mins = Math.floor(diff / 60000)
  if (mins < 1) return 'agora'
  if (mins < 60) return `${mins}m`
  const hrs = Math.floor(mins / 60)
  if (hrs < 24) return `${hrs}h`
  return `${Math.floor(hrs / 24)}d`
}

export default function ChatPage() {
  const [conversations, setConversations] = useState<Conversation[]>([])
  const [currentProfile, setCurrentProfile] = useState<Profile | null>(null)
  const [loading, setLoading] = useState(true)
  const supabase = createClient()

  useEffect(() => {
    const load = async () => {
      try {
        const { data: { user } } = await supabase.auth.getUser()
        if (!user) { setLoading(false); return }

        const { data: profileData } = await supabase
          .from('profiles')
          .select('*')
          .eq('user_id', user.id)
          .single()

        if (!profileData) { setLoading(false); return }
        setCurrentProfile(profileData)

        const { data: msgs } = await supabase
          .from('messages')
          .select('*, sender:profiles!sender_id(*), receiver:profiles!receiver_id(*)')
          .or(`sender_id.eq.${profileData.id},receiver_id.eq.${profileData.id}`)
          .order('created_at', { ascending: false })
          .limit(200)

        if (!msgs) { setLoading(false); return }

        const convMap = new Map<string, Conversation>()
        for (const msg of msgs as (Message & { sender: Profile; receiver: Profile })[]) {
          const partner = msg.sender_id === profileData.id ? msg.receiver : msg.sender
          if (!partner) continue
          if (!convMap.has(partner.id)) {
            convMap.set(partner.id, { partner, lastMessage: msg, unreadCount: 0 })
          }
          if (msg.receiver_id === profileData.id && !msg.read) {
            convMap.get(partner.id)!.unreadCount++
          }
        }

        setConversations(Array.from(convMap.values()))
      } finally {
        setLoading(false)
      }
    }
    load()
  }, [])

  if (loading) {
    return (
      <div className="min-h-screen bg-black flex items-center justify-center">
        <p className="text-muted">Carregando...</p>
      </div>
    )
  }

  if (!currentProfile) {
    return (
      <div className="min-h-screen bg-black flex items-center justify-center">
        <p className="text-muted">Faça login para ver suas mensagens.</p>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-black">
      <div className="max-w-2xl mx-auto px-4 py-12">
        <h1 className="text-4xl font-bold mb-8">Mensagens</h1>

        {conversations.length === 0 ? (
          <div className="card text-center py-12">
            <p className="text-muted mb-2">Nenhuma conversa ainda.</p>
            <p className="text-sm text-muted">
              Encontre músicos em{' '}
              <Link href="/search" className="text-red hover:underline">
                Buscar
              </Link>{' '}
              e inicie uma conversa.
            </p>
          </div>
        ) : (
          <div className="space-y-1">
            {conversations.map((conv) => (
              <Link
                key={conv.partner.id}
                href={`/chat/${conv.partner.id}`}
                className="flex items-center gap-4 p-4 rounded-lg hover:bg-dark border border-transparent hover:border-border transition"
              >
                <div
                  className="w-12 h-12 rounded-full flex items-center justify-center text-lg font-bold text-white flex-shrink-0"
                  style={{ backgroundColor: conv.partner.avatar_color }}
                >
                  {conv.partner.name.charAt(0).toUpperCase()}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between mb-0.5">
                    <p className="font-semibold text-white truncate">{conv.partner.name}</p>
                    <span className="text-xs text-muted flex-shrink-0 ml-2">
                      {timeAgo(conv.lastMessage.created_at)}
                    </span>
                  </div>
                  <p className="text-sm text-muted truncate">{conv.lastMessage.content}</p>
                </div>
                {conv.unreadCount > 0 && (
                  <span className="min-w-[22px] h-[22px] bg-red rounded-full text-xs text-white flex items-center justify-center px-1 font-bold flex-shrink-0">
                    {conv.unreadCount > 9 ? '9+' : conv.unreadCount}
                  </span>
                )}
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
