"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { DashboardLayout } from "@/components/layout/dashboard-layout";
import { useAuth } from "@/components/providers/auth-provider";
import { fetchApi } from "@/lib/api";
import { VideoPlayerModal } from "@/components/media/video-player-modal";
import {
  Video,
  Plus,
  Calendar,
  Clock,
  Users,
  Play,
  Square,
  Trash2,
  RefreshCw,
  ShieldAlert,
  ArrowLeft,
  Download,
  Film,
  X,
  AlertCircle,
  Zap,
  Lock,
} from "lucide-react";

const LiveKitClassRoomV2 = dynamic(
  () => import("@/components/live-class/livekit-room-v2").then((m) => m.LiveKitClassRoomV2),
  {
    ssr: false,
    loading: () => (
      <div className="flex flex-col items-center justify-center h-screen w-screen bg-[#0b0c10] text-white gap-3">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-indigo-500 border-t-transparent" />
        <p className="text-xs text-white/70 font-medium">Entering Staff Meeting Room...</p>
      </div>
    ),
  }
);

interface StaffMeeting {
  id: string;
  title: string;
  subject: string;
  teacherName: string;
  description?: string | null;
  status: "SCHEDULED" | "LIVE" | "ENDED" | "CANCELLED";
  scheduledAt: string;
  duration: number;
  roomId: string;
  recordingUrl?: string | null;
  recordingStatus?: string | null;
  centre?: { id: string; name: string } | null;
}

interface CentreOption {
  id: string;
  name: string;
}

function getDefaultDateTimeLocal() {
  const d = new Date(Date.now() + 15 * 60 * 1000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export default function StaffMeetingsPage() {
  const { role, email, userId, name: authUserName } = useAuth();
  const [mounted, setMounted] = useState(false);
  const [authResolved, setAuthResolved] = useState(false);

  const [meetings, setMeetings] = useState<StaffMeeting[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filterTab, setFilterTab] = useState<"ALL" | "LIVE" | "UPCOMING" | "ENDED">("ALL");

  const [activeMeeting, setActiveMeeting] = useState<StaffMeeting | null>(null);
  const [isFloatingPiP, setIsFloatingPiP] = useState(false);

  const [showScheduleModal, setShowScheduleModal] = useState(false);
  const [startingInstant, setStartingInstant] = useState(false);
  const [playingRecording, setPlayingRecording] = useState<{ id: string; url: string; title: string } | null>(null);

  useEffect(() => {
    setMounted(true);
    fetch("/api/auth/me", { credentials: "include" })
      .catch(() => {})
      .finally(() => setAuthResolved(true));
  }, []);

  const normalizedRole = role ? role.toUpperCase().replace(/\s+/g, "_") : "";
  const isStaff = Boolean(
    normalizedRole &&
      !["STUDENT", "PUBLIC_LEARNER"].includes(normalizedRole) &&
      ["SUPER_ADMIN", "CENTRE_ADMIN", "ADMIN", "TEACHER", "STAFF", "EDUCATOR", "MODERATOR", "HOST", "INSTRUCTOR"].includes(normalizedRole)
  );

  const stableIdentity = useMemo(() => {
    if (userId) return `staff_${userId}`;
    if (email) return `staff_${email.replace(/[^a-zA-Z0-9]/g, "_")}`;
    return `staff_${Math.random().toString(36).slice(2, 9)}`;
  }, [userId, email]);

  const loadMeetings = useCallback(async () => {
    if (!isStaff) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const data = await fetchApi<StaffMeeting[]>("/live-class/staff-meetings");
      setMeetings(Array.isArray(data) ? data : []);
    } catch (e: any) {
      setError(e?.message || "Failed to load staff meetings");
    } finally {
      setLoading(false);
    }
  }, [isStaff]);

  useEffect(() => {
    if (mounted && authResolved && isStaff) {
      loadMeetings();
    } else if (mounted && authResolved) {
      setLoading(false);
    }
  }, [mounted, authResolved, isStaff, loadMeetings]);

  const handleStartInstantMeeting = async () => {
    setStartingInstant(true);
    setError(null);
    try {
      const created = await fetchApi<StaffMeeting>("/live-class/staff-meetings", {
        method: "POST",
        body: JSON.stringify({
          title: `Staff Sync · ${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`,
          subject: "Staff Meeting",
          teacherName: authUserName || (email ? email.split("@")[0] : "Staff"),
          duration: 60,
          startNow: true,
        }),
      });
      setMeetings((prev) => [created, ...prev]);
      setActiveMeeting(created);
    } catch (e: any) {
      setError(e?.message || "Failed to start instant staff meeting");
    } finally {
      setStartingInstant(false);
    }
  };

  const handleStatusChange = async (id: string, status: "SCHEDULED" | "LIVE" | "ENDED") => {
    try {
      await fetchApi(`/live-class/${id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      await loadMeetings();
    } catch (e: any) {
      alert(`Failed to update meeting status: ${e?.message || e}`);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Are you sure you want to delete this staff meeting?")) return;
    try {
      await fetchApi(`/live-class/${id}`, { method: "DELETE" });
      setMeetings((prev) => prev.filter((m) => m.id !== id));
    } catch (e: any) {
      alert(`Failed to delete meeting: ${e?.message || e}`);
    }
  };

  const handleDownloadRecording = async (meetingId: string, title?: string) => {
    try {
      const res = await fetchApi<{ downloadUrl: string; fileName?: string }>(
        `/live-class/${meetingId}/recording/download-url`
      );
      if (res?.downloadUrl) {
        const a = document.createElement("a");
        a.href = res.downloadUrl;
        a.download = res.fileName || `${title || "staff-meeting-recording"}.mp4`;
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        document.body.appendChild(a);
        a.click();
        a.remove();
      }
    } catch (e: any) {
      alert(`Failed to download recording: ${e?.message || e}`);
    }
  };

  const filteredMeetings = useMemo(() => {
    return meetings.filter((m) => {
      if (filterTab === "LIVE") return m.status === "LIVE";
      if (filterTab === "UPCOMING") return m.status === "SCHEDULED";
      if (filterTab === "ENDED") return m.status === "ENDED";
      return true;
    });
  }, [meetings, filterTab]);

  if (!mounted || (!role && !authResolved)) {
    return (
      <div className="flex flex-col items-center justify-center h-screen w-screen bg-[#06080f] text-white gap-3">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-indigo-500 border-t-transparent" />
        <p className="text-xs text-white/70 font-medium">Loading Staff Meetings...</p>
      </div>
    );
  }

  // Hard client-side guard: Students and Public Learners can never access Staff Meetings
  if (!isStaff) {
    return (
      <DashboardLayout title="Staff Meetings">
        <div className="min-h-[75vh] flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-2xl border border-rose-200 bg-white p-8 text-center shadow-lg">
            <div className="w-14 h-14 rounded-2xl bg-rose-50 text-rose-600 border border-rose-200 flex items-center justify-center mx-auto mb-5">
              <ShieldAlert className="w-7 h-7" />
            </div>
            <h2 className="text-xl font-bold text-slate-900 tracking-tight">Staff-Only Area</h2>
            <p className="text-xs font-semibold uppercase tracking-wider text-rose-600 mt-1">
              Access Restricted
            </p>
            <p className="text-sm text-slate-600 mt-3 leading-relaxed">
              This meeting space is strictly reserved for staff and faculty members. Students do not have access to staff meetings.
            </p>
            <div className="mt-6">
              <Link
                href="/"
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shadow-xs transition-colors"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Return to Dashboard</span>
              </Link>
            </div>
          </div>
        </div>
      </DashboardLayout>
    );
  }

  return (
    <>
      {(!activeMeeting || isFloatingPiP) && (
        <DashboardLayout title="Staff Meetings" module="LIVE_CLASSES">
          <div className="flex flex-col min-h-screen bg-[#f8fafc]">
            {/* Header */}
            <header className="sticky top-0 z-20 bg-white/95 backdrop-blur-md border-b border-slate-200 px-4 sm:px-8 py-4">
              <div className="max-w-7xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-xl bg-gradient-to-tr from-slate-900 via-indigo-800 to-indigo-600 text-white flex items-center justify-center shadow-md">
                    <Lock className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h1 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight">Staff Meetings</h1>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200 uppercase tracking-wider">
                        Staff Only
                      </span>
                    </div>
                    <p className="text-xs text-slate-500">Private faculty & admin video meetings (hidden from all students)</p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={loadMeetings}
                    aria-label="Refresh staff meetings"
                    className="h-9 w-9 flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 transition-colors"
                    title="Refresh"
                  >
                    <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin text-indigo-600" : ""}`} />
                  </button>

                  <button
                    onClick={handleStartInstantMeeting}
                    disabled={startingInstant}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 px-3.5 py-2 text-xs font-semibold transition-colors disabled:opacity-60"
                  >
                    <Zap className="h-3.5 w-3.5" />
                    <span>{startingInstant ? "Starting..." : "Instant Meeting"}</span>
                  </button>

                  <button
                    onClick={() => setShowScheduleModal(true)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white px-3.5 py-2 text-xs font-semibold shadow-sm transition-colors"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Schedule Meeting</span>
                  </button>
                </div>
              </div>
            </header>

            {/* Body */}
            <main className="max-w-7xl mx-auto w-full p-4 sm:p-8 space-y-6 flex-1">
              {error && (
                <div className="flex items-center gap-3 rounded-xl bg-rose-50 border border-rose-200 p-4 text-xs sm:text-sm text-rose-700">
                  <AlertCircle className="h-5 w-5 shrink-0 text-rose-600" />
                  <div className="flex-1 font-medium">{error}</div>
                  <button onClick={loadMeetings} className="text-xs font-bold underline">Retry</button>
                </div>
              )}

              {/* Filter Tabs */}
              <div className="flex items-center gap-1.5 bg-white p-2 rounded-2xl border border-slate-200 w-fit">
                {(
                  [
                    { id: "ALL", label: "All Meetings", count: meetings.length },
                    { id: "LIVE", label: "Live Now", count: meetings.filter((m) => m.status === "LIVE").length },
                    { id: "UPCOMING", label: "Scheduled", count: meetings.filter((m) => m.status === "SCHEDULED").length },
                    { id: "ENDED", label: "Past", count: meetings.filter((m) => m.status === "ENDED").length },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    onClick={() => setFilterTab(tab.id)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all ${
                      filterTab === tab.id
                        ? "bg-indigo-600 text-white shadow-xs"
                        : "text-slate-600 hover:bg-slate-100"
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span className={`text-[10px] px-1.5 py-0.5 rounded-full ${filterTab === tab.id ? "bg-white/20" : "bg-slate-100 text-slate-600"}`}>
                      {tab.count}
                    </span>
                  </button>
                ))}
              </div>

              {loading && meetings.length === 0 ? (
                <div className="py-20 flex flex-col items-center justify-center text-slate-400 gap-3">
                  <RefreshCw className="h-8 w-8 animate-spin text-indigo-600" />
                  <p className="text-xs font-medium">Loading staff meetings...</p>
                </div>
              ) : filteredMeetings.length === 0 ? (
                <div className="py-16 text-center bg-white rounded-2xl border border-slate-200 p-8 shadow-xs">
                  <div className="h-12 w-12 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center mx-auto mb-3">
                    <Video className="h-6 w-6" />
                  </div>
                  <h3 className="text-sm font-bold text-slate-800">No staff meetings yet</h3>
                  <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
                    Start an instant meeting or schedule a private faculty/admin sync above.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {filteredMeetings.map((m) => {
                    const isLive = m.status === "LIVE";
                    const isEnded = m.status === "ENDED";
                    return (
                      <div
                        key={m.id}
                        className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs hover:shadow-md transition-all flex flex-col justify-between gap-4"
                      >
                        <div className="space-y-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wider border ${
                                isLive
                                  ? "bg-rose-50 text-rose-600 border-rose-200"
                                  : isEnded
                                  ? "bg-slate-100 text-slate-600 border-slate-200"
                                  : "bg-indigo-50 text-indigo-700 border-indigo-200"
                              }`}
                            >
                              {isLive ? "Live Now" : isEnded ? "Ended" : "Scheduled"}
                            </span>
                            {m.centre?.name && (
                              <span className="text-[11px] font-medium text-slate-500 truncate">
                                {m.centre.name}
                              </span>
                            )}
                          </div>

                          <h3 className="text-sm font-bold text-slate-900 line-clamp-1">{m.title}</h3>
                          {m.description && (
                            <p className="text-xs text-slate-500 line-clamp-2">{m.description}</p>
                          )}

                          <div className="space-y-1 pt-1 text-xs text-slate-500">
                            <div className="flex items-center gap-1.5">
                              <Users className="h-3.5 w-3.5 text-indigo-500" />
                              <span>Host: {m.teacherName}</span>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <Calendar className="h-3.5 w-3.5 text-indigo-500" />
                              <span>
                                {new Date(m.scheduledAt).toLocaleString("en-IN", {
                                  month: "short",
                                  day: "numeric",
                                  hour: "2-digit",
                                  minute: "2-digit",
                                })}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <Clock className="h-3.5 w-3.5 text-indigo-500" />
                              <span>{m.duration} mins</span>
                            </div>
                          </div>

                          {m.recordingUrl && (
                            <div className="mt-2 rounded-xl border border-indigo-200 bg-indigo-50/50 p-3 space-y-2">
                              <div className="flex items-center gap-2 text-xs font-bold text-indigo-900">
                                <Film className="h-3.5 w-3.5 text-indigo-600" />
                                <span>Meeting Recording</span>
                              </div>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPlayingRecording({
                                      id: m.id,
                                      url: m.recordingUrl!,
                                      title: m.title,
                                    })
                                  }
                                  className="flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold"
                                >
                                  <Play size={12} className="fill-white" />
                                  <span>Watch</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDownloadRecording(m.id, m.title)}
                                  className="inline-flex items-center justify-center gap-1 py-1.5 px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-indigo-50 text-slate-700 hover:text-indigo-700 text-xs font-bold"
                                  title="Download Recording"
                                >
                                  <Download size={12} />
                                  <span>Download</span>
                                </button>
                              </div>
                            </div>
                          )}
                        </div>

                        <div className="flex items-center gap-2 pt-3 border-t border-slate-100">
                          {!isEnded && (
                            <button
                              onClick={() => setActiveMeeting(m)}
                              className={`flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl text-xs font-bold text-white transition-all ${
                                isLive
                                  ? "bg-rose-600 hover:bg-rose-700"
                                  : "bg-indigo-600 hover:bg-indigo-700"
                              }`}
                            >
                              <Video className="h-3.5 w-3.5" />
                              <span>{isLive ? "Join Meeting" : "Enter Room"}</span>
                            </button>
                          )}

                          {m.status === "SCHEDULED" && (
                            <button
                              onClick={() => handleStatusChange(m.id, "LIVE")}
                              className="px-2.5 py-2 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-bold"
                              title="Mark Meeting Live"
                            >
                              Start
                            </button>
                          )}

                          {isLive && (
                            <button
                              onClick={() => handleStatusChange(m.id, "ENDED")}
                              className="p-2 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-600"
                              title="End Meeting"
                            >
                              <Square className="h-3.5 w-3.5 fill-current" />
                            </button>
                          )}

                          <button
                            onClick={() => handleDelete(m.id)}
                            className="p-2 rounded-xl border border-slate-200 text-slate-500 hover:bg-rose-50 hover:text-rose-600 hover:border-rose-200 transition-colors"
                            title="Delete Meeting"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </main>
          </div>
        </DashboardLayout>
      )}

      {activeMeeting && (
        <div
          className={
            isFloatingPiP
              ? "fixed bottom-5 right-5 z-50 w-80 sm:w-96 md:w-[420px] h-60 sm:h-72 rounded-2xl shadow-2xl border border-white/20 bg-[#0c0e17]/98 backdrop-blur-2xl flex flex-col overflow-hidden transition-all duration-300 ring-1 ring-white/10"
              : "fixed inset-0 z-50 bg-[#0b0c10] flex flex-col h-[100dvh] overflow-hidden"
          }
        >
          <LiveKitClassRoomV2
            classId={activeMeeting.id}
            roomId={activeMeeting.roomId || activeMeeting.id}
            identity={stableIdentity}
            name={authUserName || (email ? email.split("@")[0] : "Staff")}
            role={normalizedRole || "TEACHER"}
            isWebinar={false}
            classTitle={activeMeeting.title}
            subject={activeMeeting.subject || "Staff Meeting"}
            teacherName={activeMeeting.teacherName}
            isFloatingPiP={isFloatingPiP}
            onTogglePiP={setIsFloatingPiP}
            onLeave={() => {
              setIsFloatingPiP(false);
              setActiveMeeting(null);
              loadMeetings();
            }}
          />
        </div>
      )}

      {showScheduleModal && (
        <ScheduleStaffMeetingModal
          email={email}
          defaultName={authUserName}
          onClose={() => setShowScheduleModal(false)}
          onCreated={(created) => {
            setMeetings((prev) => [created, ...prev]);
            setShowScheduleModal(false);
          }}
        />
      )}

      {playingRecording && (
        <VideoPlayerModal
          video={{
            url: playingRecording.url,
            title: playingRecording.title,
          }}
          onDownload={() => handleDownloadRecording(playingRecording.id, playingRecording.title)}
          onClose={() => setPlayingRecording(null)}
        />
      )}
    </>
  );
}

function ScheduleStaffMeetingModal({
  email,
  defaultName,
  onClose,
  onCreated,
}: {
  email: string | null;
  defaultName: string | null;
  onClose: () => void;
  onCreated: (meeting: StaffMeeting) => void;
}) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [dateTime, setDateTime] = useState(getDefaultDateTimeLocal);
  const [duration, setDuration] = useState("60");
  const [centreId, setCentreId] = useState("");
  const [centres, setCentres] = useState<CentreOption[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    fetchApi<CentreOption[]>("/setup/centres")
      .then((c) => setCentres(Array.isArray(c) ? c : []))
      .catch(() => {});
  }, []);

  const handleSubmit = async () => {
    if (!title.trim() || !dateTime) {
      setError("Please fill in Meeting Title and Date & Time.");
      return;
    }
    setSubmitting(true);
    setError("");
    try {
      const created = await fetchApi<StaffMeeting>("/live-class/staff-meetings", {
        method: "POST",
        body: JSON.stringify({
          title: title.trim(),
          subject: "Staff Meeting",
          description: description.trim() || undefined,
          teacherName: defaultName || (email ? email.split("@")[0] : "Staff"),
          scheduledAt: new Date(dateTime).toISOString(),
          duration: Number(duration) || 60,
          centreId: centreId || undefined,
        }),
      });
      onCreated(created);
    } catch (e: any) {
      setError(e?.message || "Failed to schedule staff meeting");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 overflow-y-auto">
      <div className="w-full max-w-lg bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden my-8">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50">
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-xl bg-indigo-100 text-indigo-600 flex items-center justify-center">
              <Lock className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900">Schedule Staff Meeting</h2>
              <p className="text-[11px] text-slate-500">Only visible to teachers and administrators</p>
            </div>
          </div>
          <button onClick={onClose} aria-label="Close dialog" className="text-slate-400 hover:text-slate-600 p-1">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-6 space-y-4 max-h-[75vh] overflow-y-auto">
          {error && (
            <div className="text-xs text-rose-600 bg-rose-50 border border-rose-200 p-3 rounded-xl flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Meeting Title *</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Weekly Faculty Academic Review"
              className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Date & Time *</label>
              <input
                type="datetime-local"
                value={dateTime}
                onChange={(e) => setDateTime(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Duration</label>
              <select
                value={duration}
                onChange={(e) => setDuration(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
              >
                <option value="30">30 minutes</option>
                <option value="45">45 minutes</option>
                <option value="60">60 minutes (1 hour)</option>
                <option value="90">90 minutes (1.5 hours)</option>
                <option value="120">120 minutes (2 hours)</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Centre / Branch</label>
            <select
              value={centreId}
              onChange={(e) => setCentreId(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none"
            >
              <option value="">All Centres</option>
              {centres.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Agenda / Notes (Optional)</label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Meeting agenda or discussion points..."
              className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
            />
          </div>
        </div>

        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-slate-200 bg-slate-50">
          <button onClick={onClose} className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-800">
            Cancel
          </button>
          <button
            onClick={handleSubmit}
            disabled={submitting}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white px-5 py-2 text-xs font-semibold shadow-xs disabled:opacity-60"
          >
            {submitting ? "Scheduling..." : "Schedule Meeting"}
          </button>
        </div>
      </div>
    </div>
  );
}
