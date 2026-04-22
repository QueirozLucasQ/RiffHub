'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import type { Message, Profile } from '@/lib/types'

function formatTime(dateStr: string): string {
  return new Date(dateStr).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
}

interface Props {
  params: { userId: string }
}

export default function ChatConversationPage({ params }: Props) {
  const [messages, setMessages] = useState<Message[]>([])
  const [partnerProfile, setPartnerProfile] = useState<Profile | null>(null)
  const [currentProfile, setCurrentProfile] = useState<Profile | null>(null)
  const [newMessage, setNewMessage] = useState('')
  const [loading, setLoading] = useState(true)
  const [sending, setSending] = useState(false)
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const supabase = createClient()

  useEffect(() => {
    const load = async () => {
      try {
        const { data: { user } } = await supabase.auth.getUser()
        if (!user) { setLoading(false); return }

        const { data: myProfile } = await supabase
          .from('profiles').select('*').eq('user_id', user.id).single()
        if (!myProfile) { setLoading(false); return }
        setCurrentProfile(myProfile)

        const { data: partner } = await supabase
          .from('profiles').select('*').eq('id', params.userId).single()
        if (partner) setPartnerProfile(partner)

        const { data: msgs } = await supabase
          .from('messages')
          .select('*, sender:profiles!sender_id(*), receiver:profiles!receiver_id(*)')
          .or(
            `and(sender_id.eq.${myProfile.id},receiver_id.eq.${params.userId}),and(sender_id.eq.${params.userId},receiver_id.eq.${myProfile.id})`
          )
          .order('created_at', { ascending: true })

        if (msgs) setMessages(msgs as Message[])

        await supabase
          .from('messages')
          .update({ read: true })
          .eq('receiver_id', myProfile.id)
          .eq('sender_id', params.userId)
          .eq('read', false)
      } finally {
        setLoading(false)
      }
    }
    load()
  }, [params.userId])

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  useEffect(() => {
    if (!currentProfile) return

    const channel = supabase
      .channel(`chat:${currentProfile.id}:${params.userId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'messages',
          filter: `receiver_id=eq.${currentProfile.id}`,
        },
        async (payload) => {
          const newMsg = payload.new as Message
          if (newMsg.sender_id !== params.userId) return

          const { data: senderData } = await supabase
            .from('profiles').select('*').eq('id', newMsg.sender_id).single()

          setMessages((prev) => [...prev, { ...newMsg, sender: senderData ?? undefined }])

          await supabase.from('messages').update({ read: true }).eq('id', newMsg.id)
        }
      )
      .subscribe()

    return () => { supabase.removeChannel(channel) }
  }, [currentProfile, params.userId])

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newMessage.trim() || !currentProfile || sending) return
    setSending(true)

    try {
      const content = newMessage.trim()

      const { data: msg } = await supabase
        .from('messages')
        .insert({
          sender_id: currentProfile.id,
          receiver_id: params.userId,
          content,
        })
        .select('*, sender:profiles!sender_id(*)')
        .single()

      if (msg) {
        setMessages((prev) => [...prev, msg as Message])
        setNewMessage('')
      }

      await supabase.from('notifications').insert({
        user_id: params.userId,
        type: 'new_message',
        data: {
          sender_id: currentProfile.id,
          sender_name: currentProfile.name,
          message_preview: content.slice(0, 80),
        },
      })
    } finally {
      setSending(false)
    }
  }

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
        <p className="text-muted">Faça login para usar o chat.</p>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-black flex flex-col">
      {/* Header */}
      <div className="border-b border-border bg-dark sticky top-0 z-10">
        <div className="max-w-2xl mx-auto px-4 py-3 flex items-center gap-4">
          <Link href="/chat" className="text-muted hover:text-white transition text-lg">
            ←
          </Link>
          {partnerProfile && (
            <>
              <div
                className="w-9 h-9 rounded-full flex items-center justify-center text-sm font-bold text-white flex-shrink-0"
                style={{ backgroundColor: partnerProfile.avatar_color }}
              >
                {partnerProfile.name.charAt(0).toUpperCase()}
              </div>
              <div>
                <p className="font-semibold text-white leading-tight">{partnerProfile.name}</p>
                {partnerProfile.city && (
                  <p className="text-xs text-muted">{partnerProfile.city}</p>
                )}
              </div>
              <Link
                href={`/profile/${partnerProfile.id}`}
                className="ml-auto text-xs text-muted hover:text-white transition"
              >
                Ver perfil
              </Link>
            </>
          )}
        </div>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto">
        <div className="max-w-2xl mx-auto px-4 py-6 space-y-3">
          {messages.length === 0 && (
            <p className="text-center text-muted text-sm py-8">
              Nenhuma mensagem ainda. Diga olá!
            </p>
          )}
          {messages.map((msg) => {
            const isMine = msg.sender_id === currentProfile.id
            return (
              <div key={msg.id} className={`flex ${isMine ? 'justify-end' : 'justify-start'}`}>
                <div
                  className={`max-w-xs lg:max-w-md px-4 py-2 rounded-2xl text-sm ${
                    isMine
                      ? 'bg-red text-white rounded-br-sm'
                      : 'bg-dark border border-border text-white rounded-bl-sm'
                  }`}
                >
                  <p className="break-words">{msg.content}</p>
                  <p className={`text-xs mt-1 ${isMine ? 'text-white/60' : 'text-muted'}`}>
                    {formatTime(msg.created_at)}
                  </p>
                </div>
              </div>
            )
          })}
          <div ref={messagesEndRef} />
        </div>
      </div>

      {/* Input */}
      <div className="border-t border-border bg-dark sticky bottom-0">
        <div className="max-w-2xl mx-auto px-4 py-3">
          <form onSubmit={handleSend} className="flex gap-3">
            <input
              type="text"
              value={newMessage}
              onChange={(e) => setNewMessage(e.target.value)}
              placeholder="Escreva uma mensagem..."
              className="flex-1 px-4 py-2 bg-black border border-border rounded-lg text-white placeholder-muted outline-none focus:border-red transition text-sm"
              disabled={sending}
            />
            <button
              type="submit"
              disabled={sending || !newMessage.trim()}
              className="btn btn-sm btn-primary disabled:opacity-50"
            >
              Enviar
            </button>
          </form>
        </div>
      </div>
    </div>
  )
}
