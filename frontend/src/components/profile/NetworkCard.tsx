import React, { useCallback, useEffect, useState } from 'react';
import axiosClient from '@/api/axiosClient';
import { useToast } from '@/context/AppToastContext';

interface Person {
  _id: string;
  fullName: string;
  avatar?: string | null;
  role?: string;
  isFollowing: boolean;
  isMe?: boolean;
}

type Tab = 'followers' | 'following';

/** Posts / followers / following counts with lists you can follow & unfollow from. */
export const NetworkCard: React.FC = () => {
  const { showToast } = useToast();
  const [counts, setCounts] = useState<{ posts: number; followers: number; following: number } | null>(null);
  const [tab, setTab] = useState<Tab>('following');
  const [lists, setLists] = useState<Record<Tab, Person[] | null>>({ followers: null, following: null });
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [s, fr, fg] = await Promise.all([
        axiosClient.get('/users/me/social'),
        axiosClient.get('/users/me/followers'),
        axiosClient.get('/users/me/following'),
      ]);
      setCounts(s.data.data.counts);
      setLists({ followers: fr.data.data, following: fg.data.data });
    } catch {
      setLists({ followers: [], following: [] });
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const toggle = async (p: Person) => {
    if (p.isFollowing && !window.confirm(`Unfollow ${p.fullName}?`)) return;
    setBusy(p._id);
    try {
      const { data } = p.isFollowing
        ? await axiosClient.delete(`/users/${p._id}/follow`)
        : await axiosClient.post(`/users/${p._id}/follow`, {});
      const nowFollowing = !p.isFollowing;
      setCounts((c) => (data?.data?.counts ? { ...(c || data.data.counts), ...data.data.counts } : c));
      setLists((l) => {
        const mark = (arr: Person[] | null) => (arr || []).map((x) => (x._id === p._id ? { ...x, isFollowing: nowFollowing } : x));
        let following = mark(l.following);
        if (!nowFollowing) following = following.filter((x) => x._id !== p._id);
        else if (!following.some((x) => x._id === p._id)) following = [{ ...p, isFollowing: true }, ...following];
        return { followers: mark(l.followers), following };
      });
    } catch (err: any) {
      showToast(err.response?.data?.message || 'Could not update', 'error');
    } finally {
      setBusy(null);
    }
  };

  const list = lists[tab];

  return (
    <div className="p-5 rounded-2xl bg-bg-surface-1 border border-border-subtle shadow-md">
      <h2 className="text-sm font-bold text-text-primary mb-3">Your network</h2>
      <div className="grid grid-cols-3 gap-2 mb-4">
        {([
          ['Posts', counts?.posts, null],
          ['Followers', counts?.followers, 'followers'],
          ['Following', counts?.following, 'following'],
        ] as const).map(([label, value, t]) => (
          <button
            key={label}
            type="button"
            disabled={!t}
            onClick={() => t && setTab(t)}
            className={`rounded-xl py-2.5 text-center border transition-colors ${
              t && tab === t ? 'border-accent-violet bg-accent-violet/10' : 'border-border-subtle bg-bg-surface-2'
            } ${t ? 'hover:border-border-medium' : 'cursor-default'}`}
          >
            <span className="block text-lg font-bold text-text-primary">{value ?? '–'}</span>
            <span className="block text-[11px] text-text-muted">{label}</span>
          </button>
        ))}
      </div>

      {list === null ? (
        <p className="text-xs text-text-muted py-4 text-center">Loading…</p>
      ) : list.length === 0 ? (
        <p className="text-xs text-text-muted py-4 text-center">
          {tab === 'following' ? "You're not following anyone yet." : 'No followers yet.'}
        </p>
      ) : (
        <ul className="divide-y divide-border-subtle max-h-72 overflow-y-auto -mx-1">
          {list.map((p) => (
            <li key={p._id} className="flex items-center gap-3 py-2.5 px-1">
              {p.avatar ? (
                <img src={p.avatar} alt="" className="w-9 h-9 rounded-full object-cover border border-border-subtle" />
              ) : (
                <span className="w-9 h-9 rounded-full bg-accent-violet/20 text-accent-violet-mid flex items-center justify-center text-sm font-semibold">
                  {(p.fullName || '?').charAt(0).toUpperCase()}
                </span>
              )}
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-text-primary truncate">{p.fullName}</p>
                <p className="text-[11px] text-text-muted">{p.role === 'photographer' ? 'Photographer' : 'Client'}</p>
              </div>
              {!p.isMe && (
                <button
                  type="button"
                  disabled={busy === p._id}
                  onClick={() => toggle(p)}
                  className={`text-xs font-semibold px-3 py-1.5 rounded-lg border transition-colors disabled:opacity-50 ${
                    p.isFollowing
                      ? 'border-border-medium text-text-primary hover:border-danger hover:text-danger'
                      : 'border-accent-violet bg-accent-violet text-white hover:bg-accent-violet-mid'
                  }`}
                >
                  {busy === p._id ? '…' : p.isFollowing ? 'Following' : 'Follow'}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

export default NetworkCard;
