'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import AudioPlayer from '@/components/AudioPlayer'
import type { Project, ProjectApplication, ProjectTrack, ProjectDiscussion, Profile } from '@/lib/types'

interface Props {
  params: { id: string }
}

export default function ProjectDetailPage({ params }: Props) {
  const [project, setProject] = useState<Project | null>(null)
  const [tracks, setTracks] = useState<ProjectTrack[]>([])
  const [discussions, setDiscussions] = useState<ProjectDiscussion[]>([])
  const [currentProfile, setCurrentProfile] = useState<Profile | null>(null)
  const [applications, setApplications] = useState<ProjectApplication[]>([])
  const [alreadyApplied, setAlreadyApplied] = useState<Set<string>>(new Set())
  const [loading, setLoading] = useState(true)
  const [messageText, setMessageText] = useState('')

  // Modal state
  const [showApplyModal, setShowApplyModal] = useState(false)
  const [selectedTrackId, setSelectedTrackId] = useState('')
  const [applicationMessage, setApplicationMessage] = useState('')
  const [audioFile, setAudioFile] = useState<File | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState('')

  const supabase = createClient()

  useEffect(() => {
    const fetchAll = async () => {
      try {
        setLoading(true)

        const { data: projectData } = await supabase
          .from('projects')
          .select('*, owner:profiles(*)')
          .eq('id', params.id)
          .single()
        if (projectData) setProject(projectData)

        const { data: tracksData } = await supabase
          .from('project_tracks')
          .select('*, musician:profiles(*)')
          .eq('project_id', params.id)
        if (tracksData) setTracks(tracksData)

        const { data: discussionsData } = await supabase
          .from('project_discussions')
          .select('*, user:profiles(*)')
          .eq('project_id', params.id)
          .order('created_at', { ascending: false })
        if (discussionsData) setDiscussions(discussionsData)

        const { data: { user } } = await supabase.auth.getUser()
        if (user) {
          const { data: profileData } = await supabase
            .from('profiles').select('*').eq('user_id', user.id).single()
          if (profileData) {
            setCurrentProfile(profileData)

            if (projectData && profileData.id === projectData.owner_id) {
              const { data: appsData } = await supabase
                .from('project_applications')
                .select('*, applicant:profiles(*), track:project_tracks(*)')
                .eq('project_id', params.id)
                .eq('status', 'pending')
              if (appsData) setApplications(appsData as ProjectApplication[])
            }

            const { data: myApps } = await supabase
              .from('project_applications')
              .select('track_id')
              .eq('applicant_id', profileData.id)
              .eq('project_id', params.id)
            if (myApps) setAlreadyApplied(new Set(myApps.map((a: { track_id: string }) => a.track_id)))
          }
        }
      } finally {
        setLoading(false)
      }
    }
    fetchAll()
  }, [params.id])

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!messageText.trim() || !project) return
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return

    const { data: newDiscussion } = await supabase
      .from('project_discussions')
      .insert({ project_id: project.id, user_id: currentProfile?.id ?? user.id, text: messageText })
      .select('*, user:profiles(*)')
      .single()

    if (newDiscussion) {
      setDiscussions([newDiscussion, ...discussions])
      setMessageText('')
    }
  }

  const handleSubmitApplication = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!currentProfile || !project || !selectedTrackId) return
    setSubmitting(true)
    setSubmitError('')

    try {
      let audioUrl: string | null = null

      if (audioFile) {
        const ext = audioFile.name.split('.').pop()
        const path = `collab/${project.id}/${currentProfile.id}/${Date.now()}.${ext}`
        const { error: uploadError } = await supabase.storage
          .from('audio')
          .upload(path, audioFile)
        if (uploadError) throw uploadError
        const { data: { publicUrl } } = supabase.storage.from('audio').getPublicUrl(path)
        audioUrl = publicUrl
      }

      const { data: app, error: appError } = await supabase
        .from('project_applications')
        .insert({
          project_id: project.id,
          track_id: selectedTrackId,
          applicant_id: currentProfile.id,
          message: applicationMessage,
          audio_url: audioUrl,
        })
        .select()
        .single()
      if (appError) throw appError

      await supabase.from('notifications').insert({
        user_id: project.owner_id,
        type: 'collab_request',
        data: {
          project_id: project.id,
          project_title: project.title,
          application_id: app.id,
          sender_id: currentProfile.id,
          sender_name: currentProfile.name,
        },
      })

      setAlreadyApplied((prev) => new Set([...prev, selectedTrackId]))
      setShowApplyModal(false)
      setSelectedTrackId('')
      setApplicationMessage('')
      setAudioFile(null)
    } catch (err: unknown) {
      setSubmitError(err instanceof Error ? err.message : 'Erro ao enviar proposta.')
    } finally {
      setSubmitting(false)
    }
  }

  const handleAccept = async (application: ProjectApplication) => {
    await supabase
      .from('project_applications')
      .update({ status: 'accepted' })
      .eq('id', application.id)

    await supabase
      .from('project_tracks')
      .update({ musician_id: application.applicant_id, filled: true })
      .eq('id', application.track_id)

    await supabase
      .from('project_applications')
      .update({ status: 'rejected' })
      .eq('track_id', application.track_id)
      .eq('status', 'pending')
      .neq('id', application.id)

    await supabase.from('notifications').insert({
      user_id: application.applicant_id,
      type: 'collab_accepted',
      data: {
        project_id: project!.id,
        project_title: project!.title,
        application_id: application.id,
      },
    })

    setApplications((prev) => prev.filter((a) => a.track_id !== application.track_id))
    setTracks((prev) =>
      prev.map((t) =>
        t.id === application.track_id
          ? { ...t, filled: true, musician_id: application.applicant_id, musician: application.applicant }
          : t
      )
    )
  }

  const handleReject = async (application: ProjectApplication) => {
    await supabase
      .from('project_applications')
      .update({ status: 'rejected' })
      .eq('id', application.id)

    await supabase.from('notifications').insert({
      user_id: application.applicant_id,
      type: 'collab_rejected',
      data: {
        project_id: project!.id,
        project_title: project!.title,
        application_id: application.id,
      },
    })

    setApplications((prev) => prev.filter((a) => a.id !== application.id))
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-black flex items-center justify-center">
        <p className="text-muted">Carregando projeto...</p>
      </div>
    )
  }

  if (!project) {
    return (
      <div className="min-h-screen bg-black flex items-center justify-center">
        <p className="text-muted">Projeto não encontrado</p>
      </div>
    )
  }

  const filledTracks = tracks.filter((t) => t.filled).length
  const isOwner = currentProfile?.id === project.owner_id
  const availableTracks = tracks.filter((t) => !t.filled && !alreadyApplied.has(t.id))

  return (
    <div className="min-h-screen bg-black">
      <div className="max-w-7xl mx-auto px-4 py-12">
        {/* Header */}
        <div className="mb-12">
          <h1 className="text-4xl font-bold mb-4">{project.title}</h1>
          <p className="text-lg text-muted mb-4">{project.description}</p>
          <div className="flex flex-wrap gap-3 items-center">
            <span className="badge badge-blue">{project.style}</span>
            <span className="badge badge-blue">{project.bpm} BPM</span>
            <span className="badge badge-blue">Chave: {project.key}</span>
            {project.owner && (
              <span className="text-sm text-muted">
                por <span className="text-white font-semibold">{project.owner.name}</span>
              </span>
            )}
          </div>
        </div>

        <div className="grid lg:grid-cols-3 gap-8">
          {/* Left Side */}
          <div className="lg:col-span-2 space-y-8">
            {/* Pending Applications (owner only) */}
            {isOwner && applications.length > 0 && (
              <div className="card border border-yellow-600/40">
                <h2 className="text-xl font-bold mb-6 flex items-center gap-2">
                  Propostas Pendentes
                  <span className="badge badge-blue">{applications.length}</span>
                </h2>
                <div className="space-y-6">
                  {applications.map((app) => (
                    <div key={app.id} className="p-4 bg-dark rounded border border-border">
                      <div className="flex items-center gap-3 mb-3">
                        {app.applicant && (
                          <>
                            <div
                              className="w-9 h-9 rounded-full flex items-center justify-center text-sm font-bold text-white flex-shrink-0"
                              style={{ backgroundColor: app.applicant.avatar_color }}
                            >
                              {app.applicant.name.charAt(0).toUpperCase()}
                            </div>
                            <div>
                              <p className="font-semibold">{app.applicant.name}</p>
                              <p className="text-xs text-muted">
                                Instrumento: <span className="text-white">{app.track?.instrument ?? '—'}</span>
                              </p>
                            </div>
                          </>
                        )}
                      </div>
                      {app.message && (
                        <p className="text-sm text-muted mb-3 italic">"{app.message}"</p>
                      )}
                      {app.audio_url && (
                        <div className="mb-4">
                          <p className="text-xs text-muted mb-2">Áudio de demonstração:</p>
                          <AudioPlayer src={app.audio_url} />
                        </div>
                      )}
                      <div className="flex gap-3">
                        <button
                          onClick={() => handleAccept(app)}
                          className="btn btn-sm btn-primary"
                        >
                          ✓ Aceitar
                        </button>
                        <button
                          onClick={() => handleReject(app)}
                          className="btn btn-sm btn-secondary"
                        >
                          ✗ Rejeitar
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Tracks */}
            <div className="card">
              <h2 className="text-2xl font-bold mb-6">Instrumentos Necessários</h2>
              <div className="space-y-3">
                {tracks.length > 0 ? (
                  tracks.map((track) => (
                    <div
                      key={track.id}
                      className="flex items-center justify-between p-4 bg-dark rounded border border-border"
                    >
                      <div>
                        <p className="font-semibold">{track.instrument}</p>
                        {track.musician && (
                          <p className="text-sm text-muted">{track.musician.name}</p>
                        )}
                      </div>
                      <span className={`text-sm font-semibold ${track.filled ? 'text-green-500' : 'text-yellow-500'}`}>
                        {track.filled ? '✓ Preenchido' : '○ Vago'}
                      </span>
                    </div>
                  ))
                ) : (
                  <p className="text-muted">Nenhum instrumento adicionado ainda</p>
                )}
              </div>
              <div className="mt-6 h-2 bg-border rounded-full overflow-hidden">
                <div
                  className="h-full bg-blue transition-all"
                  style={{ width: `${tracks.length > 0 ? (filledTracks / tracks.length) * 100 : 0}%` }}
                />
              </div>
              <p className="text-sm text-muted mt-2">
                {filledTracks}/{tracks.length} instrumentos preenchidos
              </p>
            </div>

            {/* Discussion */}
            <div className="card">
              <h2 className="text-2xl font-bold mb-6">Discussão</h2>
              <div className="space-y-4 mb-6 max-h-96 overflow-y-auto">
                {discussions.length > 0 ? (
                  discussions.map((discussion) => (
                    <div key={discussion.id} className="flex gap-3 p-3 bg-dark rounded">
                      {discussion.user && (
                        <>
                          <div
                            className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold text-white flex-shrink-0"
                            style={{ backgroundColor: discussion.user.avatar_color }}
                          >
                            {discussion.user.name.charAt(0).toUpperCase()}
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-semibold">{discussion.user.name}</p>
                            <p className="text-sm text-white break-words">{discussion.text}</p>
                          </div>
                        </>
                      )}
                    </div>
                  ))
                ) : (
                  <p className="text-muted text-sm">Sem mensagens ainda. Seja o primeiro a comentar!</p>
                )}
              </div>
              <form onSubmit={handleSendMessage} className="flex gap-3 border-t border-border pt-4">
                <input
                  type="text"
                  value={messageText}
                  onChange={(e) => setMessageText(e.target.value)}
                  placeholder="Escreva uma mensagem..."
                  className="flex-1 px-4 py-2 bg-dark border border-border rounded text-white placeholder-muted outline-none focus:border-blue transition"
                />
                <button type="submit" className="btn btn-sm btn-primary">
                  Enviar
                </button>
              </form>
            </div>
          </div>

          {/* Right Side */}
          <div className="space-y-8">
            {/* Contribute */}
            <div className="card">
              <h3 className="font-bold mb-4">Contribuir</h3>
              {isOwner ? (
                <p className="text-sm text-muted">Você é o criador deste projeto.</p>
              ) : currentProfile ? (
                availableTracks.length > 0 ? (
                  <button
                    className="w-full btn btn-primary btn-sm"
                    onClick={() => setShowApplyModal(true)}
                  >
                    Propor Instrumento
                  </button>
                ) : (
                  <p className="text-sm text-muted">
                    {tracks.every((t) => t.filled)
                      ? 'Todos os instrumentos já foram preenchidos.'
                      : 'Você já se candidatou para todos os instrumentos disponíveis.'}
                  </p>
                )
              ) : (
                <p className="text-sm text-muted text-center">
                  <a href="/" className="text-red hover:underline">Faça login</a> para colaborar
                </p>
              )}
            </div>

            {/* Musicians */}
            <div className="card">
              <h3 className="font-bold mb-4">Músicos Envolvidos</h3>
              <div className="space-y-3">
                {project.owner && (
                  <div className="flex items-center gap-3 p-3 bg-dark rounded">
                    <div
                      className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold text-white"
                      style={{ backgroundColor: project.owner.avatar_color }}
                    >
                      {project.owner.name.charAt(0).toUpperCase()}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold">{project.owner.name}</p>
                      <p className="text-xs text-muted">Criador</p>
                    </div>
                  </div>
                )}
                {tracks.filter((t) => t.musician).map((track) => (
                  <div key={track.id} className="flex items-center gap-3 p-3 bg-dark rounded">
                    {track.musician && (
                      <>
                        <div
                          className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold text-white"
                          style={{ backgroundColor: track.musician.avatar_color }}
                        >
                          {track.musician.name.charAt(0).toUpperCase()}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-semibold">{track.musician.name}</p>
                          <p className="text-xs text-muted">{track.instrument}</p>
                        </div>
                      </>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Tech Details */}
            <div className="card">
              <h3 className="font-bold mb-4">Detalhes Técnicos</h3>
              <div className="space-y-3 text-sm">
                <div><p className="text-muted">Estilo</p><p className="text-white font-semibold">{project.style}</p></div>
                <div><p className="text-muted">BPM</p><p className="text-white font-semibold">{project.bpm}</p></div>
                <div><p className="text-muted">Chave</p><p className="text-white font-semibold">{project.key}</p></div>
                <div><p className="text-muted">Status</p><p className="text-white font-semibold capitalize">{project.status}</p></div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Apply Modal */}
      {showApplyModal && (
        <div
          className="fixed inset-0 bg-black/70 z-50 flex items-start justify-center px-4 pt-16"
          onClick={(e) => { if (e.target === e.currentTarget) setShowApplyModal(false) }}
        >
          <div className="card w-full max-w-md relative">
            <button
              onClick={() => setShowApplyModal(false)}
              className="absolute top-4 right-4 text-muted hover:text-white transition text-lg leading-none"
            >
              ✕
            </button>
            <h2 className="text-xl font-bold mb-6">Propor Instrumento</h2>

            <form onSubmit={handleSubmitApplication} className="space-y-4">
              <div>
                <label className="block text-sm text-muted mb-1">Qual instrumento? *</label>
                <select
                  value={selectedTrackId}
                  onChange={(e) => setSelectedTrackId(e.target.value)}
                  required
                  className="w-full px-4 py-2 bg-dark border border-border rounded text-white outline-none focus:border-blue transition"
                >
                  <option value="">Selecione...</option>
                  {availableTracks.map((t) => (
                    <option key={t.id} value={t.id}>{t.instrument}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-sm text-muted mb-1">Mensagem (opcional)</label>
                <textarea
                  value={applicationMessage}
                  onChange={(e) => setApplicationMessage(e.target.value)}
                  placeholder="Conte um pouco sobre sua experiência com este instrumento..."
                  rows={3}
                  className="w-full px-4 py-2 bg-dark border border-border rounded text-white placeholder-muted outline-none focus:border-blue transition resize-none"
                />
              </div>

              <div>
                <label className="block text-sm text-muted mb-1">Áudio de demonstração (opcional)</label>
                <input
                  type="file"
                  accept="audio/*"
                  onChange={(e) => setAudioFile(e.target.files?.[0] ?? null)}
                  className="w-full text-sm text-muted file:mr-3 file:py-1.5 file:px-3 file:rounded file:border-0 file:text-sm file:bg-border file:text-white hover:file:bg-red file:transition"
                />
                {audioFile && (
                  <p className="text-xs text-muted mt-1">Selecionado: {audioFile.name}</p>
                )}
              </div>

              {submitError && (
                <p className="text-sm text-red">{submitError}</p>
              )}

              <button
                type="submit"
                disabled={submitting || !selectedTrackId}
                className="w-full btn btn-primary disabled:opacity-50"
              >
                {submitting ? 'Enviando...' : 'Enviar Proposta'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
