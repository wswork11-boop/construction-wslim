import React, { useEffect, useState } from 'react';
import { apiFetch } from '../lib/api';

interface Props {
  projectId: string;
  isSiteStaff: boolean;
}

export const ProjectProgrammeTab: React.FC<Props> = ({ projectId, isSiteStaff }) => {
  const [data, setData] = useState<any | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Milestone form
  const [showMsForm, setShowMsForm] = useState(false);
  const [msName, setMsName] = useState('');
  const [msStart, setMsStart] = useState(new Date().toISOString().slice(0, 10));
  const [msEnd, setMsEnd] = useState(new Date().toISOString().slice(0, 10));
  const [msWeight, setMsWeight] = useState('10.00');
  const [msProgress, setMsProgress] = useState('0.00');
  const [msStatus, setMsStatus] = useState('NOT_STARTED');

  // EOT form
  const [showEotForm, setShowEotForm] = useState(false);
  const [eotTitle, setEotTitle] = useState('');
  const [eotReason, setEotReason] = useState('');
  const [eotReqDays, setEotReqDays] = useState('7');
  const [eotAppDays, setEotAppDays] = useState('0');
  const [eotStatus, setEotStatus] = useState('DRAFT');

  const load = async () => {
    try {
      const res = await apiFetch(`/projects/${projectId}/programme`);
      setData(res);
    } catch (err: any) {
      setError(err.message);
    }
  };

  useEffect(() => {
    load();
  }, [projectId]);

  const handleAddMilestone = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await apiFetch(`/projects/${projectId}/milestones`, {
        method: 'POST',
        body: JSON.stringify({
          sortOrder: data?.milestones?.length || 0,
          name: msName.trim(),
          plannedStart: msStart,
          plannedEnd: msEnd,
          weightPercent: msWeight,
          progressPercent: msProgress,
          status: msStatus,
        }),
      });
      setShowMsForm(false);
      setMsName('');
      await load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleUpdateProgress = async (m: any, nextProgress: string, nextStatus: string) => {
    try {
      await apiFetch(`/milestones/${m.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          sortOrder: m.sortOrder,
          name: m.name,
          plannedStart: m.plannedStart,
          plannedEnd: m.plannedEnd,
          actualStart: m.actualStart,
          actualEnd: m.actualEnd,
          weightPercent: m.weightPercent,
          progressPercent: nextProgress,
          status: nextStatus,
          notes: m.notes,
        }),
      });
      await load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleAddEot = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await apiFetch(`/projects/${projectId}/eots`, {
        method: 'POST',
        body: JSON.stringify({
          title: eotTitle.trim(),
          reason: eotReason.trim(),
          requestedDays: Number(eotReqDays) || 1,
          approvedDays: Number(eotAppDays) || 0,
          status: eotStatus,
        }),
      });
      setShowEotForm(false);
      setEotTitle('');
      setEotReason('');
      await load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  if (!data) {
    return <div className="card">{error ? <div className="err">{error}</div> : 'Loading programme...'}</div>;
  }

  const varianceNum = Number(data.scheduleVariancePercent || 0);

  return (
    <div>
      {error && <div className="err">{error}</div>}
      <div className="grid g4" style={{ marginBottom: 12 }}>
        <div className="card stat">
          <div className="small muted">Actual Progress</div>
          <div className="big">{data.actualProgressPercent}%</div>
        </div>
        <div className="card stat">
          <div className="small muted">Planned Progress (Today)</div>
          <div className="big">{data.plannedProgressPercent}%</div>
        </div>
        <div className="card stat">
          <div className="small muted">Schedule Variance</div>
          <div className="big" style={{ color: varianceNum < 0 ? '#b91c1c' : '#15803d' }}>
            {varianceNum >= 0 ? '+' : ''}
            {data.scheduleVariancePercent}%
          </div>
        </div>
        <div className="card stat">
          <div className="small muted">Revised Completion (+{data.totalApprovedEotDays}d EOT)</div>
          <div className="big" style={{ fontSize: 18 }}>
            {data.revisedCompletionDate || data.originalEndDate || '-'}
          </div>
        </div>
      </div>

      <div className="card">
        <div className="top" style={{ marginBottom: 10 }}>
          <h2 style={{ margin: 0 }}>Work Programme Milestones</h2>
          <span className="sp" />
          {!isSiteStaff && (
            <button className="btn pri sm" onClick={() => setShowMsForm(!showMsForm)}>
              + Add Milestone
            </button>
          )}
        </div>

        {showMsForm && !isSiteStaff && (
          <form onSubmit={handleAddMilestone} style={{ marginBottom: 14, paddingBottom: 12, borderBottom: '1px solid var(--line)' }}>
            <div className="grid g3">
              <div>
                <label>Milestone / Phase Name *</label>
                <input value={msName} onChange={(e) => setMsName(e.target.value)} required placeholder="e.g. Substructure & Piling" />
              </div>
              <div>
                <label>Planned Start *</label>
                <input type="date" value={msStart} onChange={(e) => setMsStart(e.target.value)} required />
              </div>
              <div>
                <label>Planned End *</label>
                <input type="date" value={msEnd} onChange={(e) => setMsEnd(e.target.value)} required />
              </div>
              <div>
                <label>Weight %</label>
                <input value={msWeight} onChange={(e) => setMsWeight(e.target.value)} />
              </div>
              <div>
                <label>Actual Progress %</label>
                <input value={msProgress} onChange={(e) => setMsProgress(e.target.value)} />
              </div>
              <div>
                <label>Status</label>
                <select value={msStatus} onChange={(e) => setMsStatus(e.target.value)}>
                  <option value="NOT_STARTED">NOT_STARTED</option>
                  <option value="IN_PROGRESS">IN_PROGRESS</option>
                  <option value="DELAYED">DELAYED</option>
                  <option value="COMPLETED">COMPLETED</option>
                </select>
              </div>
            </div>
            <div className="top" style={{ marginTop: 8, gap: 8 }}>
              <button type="submit" className="btn pri sm">Save Milestone</button>
              <button type="button" className="btn sm" onClick={() => setShowMsForm(false)}>Cancel</button>
            </div>
          </form>
        )}

        <table>
          <thead>
            <tr>
              <th>Milestone</th>
              <th>Planned Dates</th>
              <th className="num">Weight %</th>
              <th style={{ width: 180 }}>Progress</th>
              <th>Status</th>
              {!isSiteStaff && <th>Quick Update</th>}
            </tr>
          </thead>
          <tbody>
            {(data.milestones || []).map((m: any) => (
              <tr key={m.id}>
                <td className="bold">{m.name}</td>
                <td className="small">
                  {m.plannedStart} &rarr; {m.plannedEnd}
                </td>
                <td className="num">{m.weightPercent}%</td>
                <td>
                  <div style={{ background: '#e5e7eb', borderRadius: 4, height: 10, overflow: 'hidden' }}>
                    <div
                      style={{
                        width: `${Math.min(100, Number(m.progressPercent || 0))}%`,
                        background: m.status === 'DELAYED' ? '#dc2626' : '#2563eb',
                        height: '100%',
                      }}
                    />
                  </div>
                  <div className="small muted">{m.progressPercent}%</div>
                </td>
                <td>
                  <span className={`pill ${m.status === 'COMPLETED' ? 'ok' : m.status === 'DELAYED' ? 'bad' : 'warn'}`}>
                    {m.status}
                  </span>
                </td>
                {!isSiteStaff && (
                  <td>
                    <div style={{ display: 'flex', gap: 4 }}>
                      <button
                        className="btn sm"
                        onClick={() => handleUpdateProgress(m, '100.00', 'COMPLETED')}
                      >
                        100%
                      </button>
                      <button
                        className="btn sm"
                        onClick={async () => {
                          await apiFetch(`/milestones/${m.id}`, { method: 'DELETE' });
                          await load();
                        }}
                      >
                        Del
                      </button>
                    </div>
                  </td>
                )}
              </tr>
            ))}
            {(data.milestones || []).length === 0 && (
              <tr>
                <td colSpan={isSiteStaff ? 5 : 6} className="muted">
                  No milestones defined yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {!isSiteStaff && (
        <div className="card">
          <div className="top" style={{ marginBottom: 10 }}>
            <h2 style={{ margin: 0 }}>Extensions of Time (EOT)</h2>
            <span className="sp" />
            <button className="btn pri sm" onClick={() => setShowEotForm(!showEotForm)}>
              + Log EOT
            </button>
          </div>

          {showEotForm && (
            <form onSubmit={handleAddEot} style={{ marginBottom: 14, paddingBottom: 12, borderBottom: '1px solid var(--line)' }}>
              <div className="grid g3">
                <div>
                  <label>Title *</label>
                  <input value={eotTitle} onChange={(e) => setEotTitle(e.target.value)} required placeholder="e.g. Heavy Rain Delay" />
                </div>
                <div>
                  <label>Requested Days *</label>
                  <input type="number" min={1} value={eotReqDays} onChange={(e) => setEotReqDays(e.target.value)} required />
                </div>
                <div>
                  <label>Approved Days</label>
                  <input type="number" min={0} value={eotAppDays} onChange={(e) => setEotAppDays(e.target.value)} />
                </div>
                <div>
                  <label>Status</label>
                  <select value={eotStatus} onChange={(e) => setEotStatus(e.target.value)}>
                    <option value="DRAFT">DRAFT</option>
                    <option value="SUBMITTED">SUBMITTED</option>
                    <option value="APPROVED">APPROVED</option>
                    <option value="REJECTED">REJECTED</option>
                  </select>
                </div>
                <div style={{ gridColumn: 'span 2' }}>
                  <label>Reason *</label>
                  <input value={eotReason} onChange={(e) => setEotReason(e.target.value)} required />
                </div>
              </div>
              <div className="top" style={{ marginTop: 8, gap: 8 }}>
                <button type="submit" className="btn pri sm">Save EOT</button>
                <button type="button" className="btn sm" onClick={() => setShowEotForm(false)}>Cancel</button>
              </div>
            </form>
          )}

          <table>
            <thead>
              <tr>
                <th>EOT No.</th>
                <th>Title &amp; Reason</th>
                <th className="num">Requested (d)</th>
                <th className="num">Approved (d)</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {(data.eots || []).map((e: any) => (
                <tr key={e.id}>
                  <td className="bold">{e.number}</td>
                  <td>
                    <b>{e.title}</b>
                    <div className="small muted">{e.reason}</div>
                  </td>
                  <td className="num">{e.requestedDays}</td>
                  <td className="num bold">{e.approvedDays}</td>
                  <td>
                    <span className={`pill ${e.status === 'APPROVED' ? 'ok' : e.status === 'REJECTED' ? 'bad' : 'warn'}`}>
                      {e.status}
                    </span>
                  </td>
                </tr>
              ))}
              {(data.eots || []).length === 0 && (
                <tr>
                  <td colSpan={5} className="muted">No EOT applications logged.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
