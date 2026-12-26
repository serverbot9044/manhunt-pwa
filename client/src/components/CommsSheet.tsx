import React, { useRef, useState } from 'react';
import { BarChart3, Camera, HelpCircle, Mic, Play, Radio, Send, Trash2 } from 'lucide-react';
import type { RoomStateSnapshot, WalkieClip } from '@shared/types';
import { audioEngine } from '../lib/audio';
import { BottomSheet } from './BottomSheet';

interface Props {
  open: boolean;
  onClose: () => void;
  snapshot: RoomStateSnapshot;
  onSendChat: (payload: any) => void;
  onReact: (messageId: string, emoji: string) => void;
  onVotePoll: (messageId: string, optionId: string) => void;
  onPostStory: (payload: any) => void;
  onStoryComment: (storyId: string, text: string) => void;
  onDeleteStoryComment: (storyId: string, commentId: string) => void;
  onAskQuestion: (category: string, prompt: string) => void;
  onAnswerQuestion: (questionId: string, answer: string) => void;
}

const REACTIONS = ['😂', '🔥', '👀', '💀'];

export function CommsSheet({
  open,
  onClose,
  snapshot,
  onSendChat,
  onReact,
  onVotePoll,
  onPostStory,
  onStoryComment,
  onDeleteStoryComment,
  onAskQuestion,
  onAnswerQuestion,
}: Props) {
  const [tab, setTab] = useState<'team' | 'global' | 'dm' | 'stories' | 'questions' | 'radio'>('team');
  const [text, setText] = useState('');
  const [anonymous, setAnonymous] = useState(false);
  const [recipientId, setRecipientId] = useState('');
  const [pollOpen, setPollOpen] = useState(false);
  const [pollQ, setPollQ] = useState('');
  const [pollOpts, setPollOpts] = useState('Option A, Option B');
  const [recordingMemo, setRecordingMemo] = useState(false);
  const memoRecorderRef = useRef<MediaRecorder | null>(null);
  const memoChunksRef = useRef<BlobPart[]>([]);
  const memoStartRef = useRef(0);

  const [commentDraft, setCommentDraft] = useState<Record<string, string>>({});
  const [storyCaption, setStoryCaption] = useState('');
  const [qCategory, setQCategory] = useState('distance');
  const [qPrompt, setQPrompt] = useState('');
  const [ansDraft, setAnsDraft] = useState<Record<string, string>>({});

  const isAdmin = snapshot.selfRole === 'owner' || snapshot.selfRole === 'admin';
  const dmTargets = snapshot.players.filter((p) => !p.isSelf);

  const filteredMsgs = snapshot.messages.filter((m) => {
    if (tab === 'team') return m.channel === 'team';
    if (tab === 'global') return m.channel === 'global';
    if (tab === 'dm') return m.channel === 'dm';
    return false;
  });

  const handleSendText = (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    onSendChat({
      channel: tab === 'global' ? 'global' : tab === 'dm' ? 'dm' : 'team',
      recipientId: tab === 'dm' ? recipientId || dmTargets[0]?.id : undefined,
      anonymous: tab === 'global' && anonymous,
      kind: 'text',
      text: text.trim(),
    });
    setText('');
  };

  const handleSendPoll = () => {
    const opts = pollOpts
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (!pollQ.trim() || opts.length < 2) return;
    onSendChat({
      channel: tab === 'global' ? 'global' : 'team',
      kind: 'poll',
      text: pollQ.trim(),
      poll: { question: pollQ.trim(), options: opts },
    });
    setPollQ('');
    setPollOpen(false);
  };

  const handleMedia = (e: React.ChangeEvent<HTMLInputElement>, forStory = false) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result !== 'string') return;
      if (forStory) {
        onPostStory({
          caption: storyCaption.trim() || 'Live field clip',
          mediaDataUrl: reader.result,
          mediaMimeType: file.type,
          kind: 'clip',
        });
        setStoryCaption('');
      } else {
        onSendChat({
          channel: tab === 'global' ? 'global' : tab === 'dm' ? 'dm' : 'team',
          recipientId: tab === 'dm' ? recipientId || dmTargets[0]?.id : undefined,
          kind: file.type.startsWith('video/') ? 'video' : 'image',
          text: '',
          mediaDataUrl: reader.result,
          mediaMimeType: file.type,
        });
      }
    };
    reader.readAsDataURL(file);
  };

  const toggleVoiceMemo = async () => {
    if (recordingMemo) {
      memoRecorderRef.current?.stop();
      setRecordingMemo(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/mp4')
        ? 'audio/mp4'
        : undefined;
      const rec = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
      memoRecorderRef.current = rec;
      memoChunksRef.current = [];
      memoStartRef.current = Date.now();
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) memoChunksRef.current.push(ev.data);
      };
      rec.onstop = () => {
        const dur = Date.now() - memoStartRef.current;
        const usedMime = rec.mimeType || mime || 'audio/webm';
        const blob = new Blob(memoChunksRef.current, { type: usedMime });
        stream.getTracks().forEach((t) => t.stop());
        const reader = new FileReader();
        reader.onloadend = () => {
          if (typeof reader.result === 'string') {
            onSendChat({
              channel: tab === 'global' ? 'global' : tab === 'dm' ? 'dm' : 'team',
              recipientId: tab === 'dm' ? recipientId || dmTargets[0]?.id : undefined,
              kind: 'voice',
              text: 'Voice memo',
              mediaDataUrl: reader.result,
              mediaMimeType: usedMime,
              voiceDurationMs: dur,
            });
          }
        };
        reader.readAsDataURL(blob);
      };
      rec.start();
      setRecordingMemo(true);
    } catch {
      setRecordingMemo(false);
    }
  };

  const lastWalkies: WalkieClip[] =
    audioEngine.getLastThree().length > 0 ? audioEngine.getLastThree() : snapshot.recentWalkies.slice(-3).reverse();

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Comms & Feed"
      subtitle="Chat, Taunts, Stories, Clues & Radio"
      heightClass="max-h-[84dvh]"
    >
      <div className="flex flex-col gap-3 pb-3">
        {/* Tabs */}
        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar pb-1">
          {([
            ['team', 'Team'],
            ['global', 'Global'],
            ['dm', 'DMs'],
            ['stories', 'Feed'],
            ['questions', 'Clues'],
            ['radio', 'Radio'],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`h-8 px-2.5 rounded-full text-[11px] font-extrabold shrink-0 transition-colors ${
                tab === key ? 'bg-white text-[#0B0D11]' : 'bg-white/[0.07] text-slate-300'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* CHAT TABS */}
        {(tab === 'team' || tab === 'global' || tab === 'dm') && (
          <div className="flex flex-col gap-2.5">
            {tab === 'dm' && dmTargets.length > 0 && (
              <select
                value={recipientId || dmTargets[0]?.id || ''}
                onChange={(e) => setRecipientId(e.target.value)}
                className="h-9 rounded-xl bg-black/40 border border-white/10 px-3 text-xs text-white"
              >
                {dmTargets.map((p) => (
                  <option key={p.id} value={p.id}>
                    DM: {p.avatarEmoji} {p.nickname}
                  </option>
                ))}
              </select>
            )}

            <div className="flex flex-col gap-2 min-h-[200px] max-h-[42dvh] overflow-y-auto no-scrollbar pr-1">
              {filteredMsgs.length === 0 ? (
                <div className="text-center text-xs text-slate-500 py-8">No messages here yet.</div>
              ) : (
                filteredMsgs.map((m) => (
                  <div
                    key={m.id}
                    className={`rounded-2xl p-2.5 border text-xs ${
                      m.kind === 'system'
                        ? 'bg-amber-500/10 border-amber-500/25 text-amber-200 text-center'
                        : m.anonymous
                        ? 'bg-violet-950/50 border-violet-500/35'
                        : 'bg-white/[0.04] border-white/[0.08]'
                    }`}
                  >
                    {m.kind !== 'system' && (
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span className="font-extrabold flex items-center gap-1" style={{ color: m.senderColor }}>
                          <span>{m.senderAvatar}</span>
                          <span>{m.senderName}</span>
                          {m.anonymous && (
                            <span className="text-[9px] uppercase bg-violet-500/30 text-violet-200 px-1.5 py-0.5 rounded-full">
                              Taunt
                            </span>
                          )}
                        </span>
                        <span className="text-[10px] text-slate-500 tabular-nums">
                          {new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </div>
                    )}

                    {m.text && <p className="text-slate-100 whitespace-pre-wrap break-words">{m.text}</p>}

                    {m.mediaDataUrl && m.kind === 'image' && (
                      <img src={m.mediaDataUrl} alt="attachment" className="mt-1.5 rounded-xl max-h-48 object-cover" />
                    )}
                    {m.mediaDataUrl && m.kind === 'video' && (
                      <video src={m.mediaDataUrl} controls className="mt-1.5 rounded-xl max-h-48 w-full" />
                    )}
                    {m.mediaDataUrl && m.kind === 'voice' && (
                      <audio src={m.mediaDataUrl} controls className="mt-1.5 w-full h-8" />
                    )}

                    {m.poll && (
                      <div className="mt-2 flex flex-col gap-1.5">
                        {m.poll.options.map((opt) => {
                          const total = m.poll!.options.reduce((s, o) => s + o.voterIds.length, 0);
                          const pct = total > 0 ? Math.round((opt.voterIds.length / total) * 100) : 0;
                          const voted = opt.voterIds.includes(snapshot.selfId);
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => onVotePoll(m.id, opt.id)}
                              className={`relative overflow-hidden rounded-xl px-3 py-2 text-left border text-[11px] font-bold flex items-center justify-between ${
                                voted ? 'border-emerald-400 text-white' : 'border-white/10 text-slate-200'
                              }`}
                            >
                              <div
                                className="absolute inset-y-0 left-0 bg-emerald-500/25"
                                style={{ width: `${pct}%` }}
                              />
                              <span className="relative z-10">{opt.label}</span>
                              <span className="relative z-10 tabular-nums text-[10px]">
                                {opt.voterIds.length} ({pct}%)
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {m.kind !== 'system' && (
                      <div className="flex items-center gap-1 mt-1.5 flex-wrap">
                        {REACTIONS.map((em) => {
                          const count = m.reactions[em]?.length || 0;
                          const mine = m.reactions[em]?.includes(snapshot.selfId);
                          return (
                            <button
                              key={em}
                              type="button"
                              onClick={() => onReact(m.id, em)}
                              className={`px-1.5 py-0.5 rounded-full text-[10px] border ${
                                mine
                                  ? 'bg-white/20 border-white/40 text-white'
                                  : 'bg-white/[0.04] border-transparent text-slate-400'
                              }`}
                            >
                              {em} {count > 0 ? count : ''}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>

            {pollOpen && (
              <div className="rounded-2xl bg-black/45 border border-white/10 p-3 flex flex-col gap-2">
                <input
                  type="text"
                  value={pollQ}
                  onChange={(e) => setPollQ(e.target.value)}
                  placeholder="Poll question (e.g. Next zone?)"
                  className="h-9 rounded-lg bg-white/5 border border-white/10 px-2.5 text-xs text-white"
                />
                <input
                  type="text"
                  value={pollOpts}
                  onChange={(e) => setPollOpts(e.target.value)}
                  placeholder="Options separated by commas"
                  className="h-9 rounded-lg bg-white/5 border border-white/10 px-2.5 text-xs text-white"
                />
                <button
                  type="button"
                  onClick={handleSendPoll}
                  className="h-9 rounded-xl bg-emerald-500 text-[#0B0D11] text-xs font-black"
                >
                  Launch Poll
                </button>
              </div>
            )}

            <form onSubmit={handleSendText} className="flex items-center gap-1.5">
              {tab === 'global' && (
                <button
                  type="button"
                  onClick={() => setAnonymous((v) => !v)}
                  title="Anonymous Taunt"
                  className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border ${
                    anonymous
                      ? 'bg-violet-500/35 border-violet-400 text-violet-200'
                      : 'bg-white/5 border-white/10 text-slate-400'
                  }`}
                >
                  <span className="text-sm">🎭</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setPollOpen((v) => !v)}
                className="w-9 h-9 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center text-slate-300 shrink-0"
                title="Create Poll"
              >
                <BarChart3 className="w-4 h-4" />
              </button>
              <label className="w-9 h-9 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center text-slate-300 shrink-0 cursor-pointer">
                <Camera className="w-4 h-4" />
                <input type="file" accept="image/*,video/*" onChange={(e) => handleMedia(e, false)} className="hidden" />
              </label>
              <button
                type="button"
                onClick={() => void toggleVoiceMemo()}
                className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${
                  recordingMemo
                    ? 'bg-[#FF3B5C] border-white text-white animate-pulse'
                    : 'bg-white/5 border-white/10 text-slate-300'
                }`}
              >
                <Mic className="w-4 h-4" />
              </button>
              <input
                type="text"
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder={anonymous && tab === 'global' ? 'Anonymous taunt…' : 'Message…'}
                className="flex-1 h-9 rounded-xl bg-black/50 border border-white/15 px-3 text-xs text-white placeholder:text-slate-500"
              />
              <button
                type="submit"
                className="w-9 h-9 rounded-xl bg-emerald-500 text-[#0B0D11] flex items-center justify-center shrink-0"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </div>
        )}

        {/* STORIES / CAPTURE FEED */}
        {tab === 'stories' && (
          <div className="flex flex-col gap-3">
            <div className="flex gap-2">
              <input
                type="text"
                value={storyCaption}
                onChange={(e) => setStoryCaption(e.target.value)}
                placeholder="Caption your moment…"
                className="flex-1 h-9 rounded-xl bg-black/40 border border-white/10 px-3 text-xs text-white"
              />
              <label className="h-9 px-3 rounded-xl bg-amber-500 text-black text-xs font-extrabold flex items-center gap-1 cursor-pointer">
                <Camera className="w-4 h-4" />
                Post
                <input type="file" accept="image/*,video/*" onChange={(e) => handleMedia(e, true)} className="hidden" />
              </label>
            </div>

            {snapshot.stories.length === 0 ? (
              <div className="text-center text-xs text-slate-500 py-6">
                Catch proof photos &amp; game clips will appear here.
              </div>
            ) : (
              [...snapshot.stories].reverse().map((s) => (
                <div key={s.id} className="rounded-2xl bg-white/[0.04] border border-white/10 p-3 flex flex-col gap-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-white">
                      {s.authorAvatar} {s.authorName}
                    </span>
                    <span className="text-[10px] text-slate-400">
                      {new Date(s.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                  {s.mediaDataUrl && s.mediaMimeType?.startsWith('image/') && (
                    <img src={s.mediaDataUrl} alt="story" className="w-full max-h-56 object-cover rounded-xl" />
                  )}
                  {s.mediaDataUrl && s.mediaMimeType?.startsWith('video/') && (
                    <video src={s.mediaDataUrl} controls className="w-full max-h-56 rounded-xl" />
                  )}
                  <p className="text-xs text-slate-200">{s.caption}</p>

                  {s.comments.map((c) => {
                    const canDel = c.authorId === snapshot.selfId || s.authorId === snapshot.selfId || isAdmin;
                    return (
                      <div key={c.id} className="flex items-center justify-between text-[11px] bg-black/30 rounded-lg px-2 py-1.5">
                        <span className="text-slate-300">
                          <strong className="text-white">{c.authorAvatar} {c.authorName}:</strong> {c.text}
                        </span>
                        {canDel && (
                          <button
                            type="button"
                            onClick={() => onDeleteStoryComment(s.id, c.id)}
                            className="text-slate-500 hover:text-[#FF3B5C]"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    );
                  })}

                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={commentDraft[s.id] || ''}
                      onChange={(e) => setCommentDraft((d) => ({ ...d, [s.id]: e.target.value }))}
                      placeholder="Add comment…"
                      className="flex-1 h-8 rounded-lg bg-black/40 border border-white/10 px-2.5 text-[11px] text-white"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const val = commentDraft[s.id]?.trim();
                        if (!val) return;
                        onStoryComment(s.id, val);
                        setCommentDraft((d) => ({ ...d, [s.id]: '' }));
                      }}
                      className="h-8 px-2.5 rounded-lg bg-white/15 text-[11px] font-bold text-white"
                    >
                      Send
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {/* QUESTIONS / DEDUCTION CLUES */}
        {tab === 'questions' && (
          <div className="flex flex-col gap-3">
            <div className="rounded-2xl bg-black/40 border border-white/10 p-3 flex flex-col gap-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-violet-300">
                <HelpCircle className="w-4 h-4" />
                <span>Ask a Deduction Question</span>
              </div>
              <div className="flex gap-2">
                <select
                  value={qCategory}
                  onChange={(e) => setQCategory(e.target.value)}
                  className="h-9 rounded-lg bg-white/5 border border-white/10 px-2 text-xs text-white"
                >
                  <option value="distance">Distance</option>
                  <option value="direction">Direction</option>
                  <option value="landmark">Landmark</option>
                  <option value="photo">Photo Clue</option>
                  <option value="custom">Custom</option>
                </select>
                <input
                  type="text"
                  value={qPrompt}
                  onChange={(e) => setQPrompt(e.target.value)}
                  placeholder="Are you within 300m of water?"
                  className="flex-1 h-9 rounded-lg bg-white/5 border border-white/10 px-2.5 text-xs text-white"
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  if (!qPrompt.trim()) return;
                  onAskQuestion(qCategory, qPrompt.trim());
                  setQPrompt('');
                }}
                className="h-9 rounded-xl bg-violet-500 text-white text-xs font-black"
              >
                Send Question
              </button>
            </div>

            {snapshot.questions.map((q) => (
              <div key={q.id} className="rounded-2xl bg-white/[0.04] border border-white/10 p-3 text-xs flex flex-col gap-2">
                <div className="flex justify-between">
                  <span className="font-bold text-violet-300 uppercase text-[10px]">{q.category}</span>
                  <span className="text-slate-500 text-[10px]">by {q.askerName}</span>
                </div>
                <div className="text-white font-semibold">{q.prompt}</div>
                {q.answer ? (
                  <div className="rounded-lg bg-emerald-500/15 border border-emerald-500/30 p-2 text-emerald-200">
                    <strong>{q.answeredByName}:</strong> {q.answer}
                  </div>
                ) : (
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={ansDraft[q.id] || ''}
                      onChange={(e) => setAnsDraft((d) => ({ ...d, [q.id]: e.target.value }))}
                      placeholder="Reply with clue…"
                      className="flex-1 h-8 rounded-lg bg-black/40 border border-white/10 px-2 text-[11px] text-white"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const val = ansDraft[q.id]?.trim();
                        if (!val) return;
                        onAnswerQuestion(q.id, val);
                        setAnsDraft((d) => ({ ...d, [q.id]: '' }));
                      }}
                      className="h-8 px-2.5 rounded-lg bg-emerald-500 text-[#0B0D11] text-[11px] font-black"
                    >
                      Answer
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {/* WALKIE REPLAY LAST 3 */}
        {tab === 'radio' && (
          <div className="flex flex-col gap-2">
            <div className="text-xs font-bold text-slate-300 flex items-center gap-1.5">
              <Radio className="w-4 h-4 text-emerald-400" />
              <span>Replay Last 3 Transmissions</span>
            </div>
            {lastWalkies.length === 0 ? (
              <div className="text-center text-xs text-slate-500 py-6">
                No radio clips yet. Hold the Talk button on the dock to broadcast!
              </div>
            ) : (
              lastWalkies.map((clip) => (
                <div
                  key={clip.id}
                  className="rounded-2xl bg-white/[0.04] border border-white/10 p-3 flex items-center justify-between gap-2"
                >
                  <div>
                    <div className="text-xs font-bold text-white">
                      {clip.senderAvatar} {clip.senderName}{' '}
                      <span className="text-[10px] text-slate-400 uppercase">({clip.channel})</span>
                    </div>
                    <div className="text-[10px] text-slate-400 tabular-nums">
                      {(clip.durationMs / 1000).toFixed(1)}s •{' '}
                      {new Date(clip.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void audioEngine.playClipNow(clip)}
                    className="h-9 px-3 rounded-xl bg-emerald-500 text-[#0B0D11] text-xs font-black flex items-center gap-1"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    Play
                  </button>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </BottomSheet>
  );
}
