import React, { useEffect, useState } from 'react';
import { apiFetch, apiUploadFile, getFileContentUrl } from '../lib/api';

interface Props {
  projectId: string;
  isSiteStaff: boolean;
}

export const ProjectSnagsTab: React.FC<Props> = ({ projectId, isSiteStaff }) => {
  const [snags, setSnags] = useState<any[]>([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('');
  const [error, setError] = useState<string | null>(null);

  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState('');
  const [location, setLocation] = useState('');
  const [trade, setTrade] = useState('');
  const [priority, setPriority] = useState('MEDIUM');
  const [assignedSubcontractor, setAssignedSubcontractor] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [description, setDescription] = useState('');
  const [beforeFile, setBeforeFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);

  const load = async () => {
    try {
      const params = new URLSearchParams();
      if (statusFilter) params.set('status', statusFilter);
      if (priorityFilter) params.set('priority', priorityFilter);
      const res = await apiFetch(`/projects/${projectId}/snags?${params.toString()}`);
      setSnags(res.items || []);
    } catch (err: any) {
      setError(err.message);
    }
  };

  useEffect(() => {
    load();
  }, [projectId, statusFilter, priorityFilter]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      let beforePhotoFileId: string | null = null;
      if (beforeFile) {
        const uploaded = await apiUploadFile(beforeFile, 'SNAG_PHOTO');
        beforePhotoFileId = uploaded.fileId;
      }
      await apiFetch(`/projects/${projectId}/snags`, {
        method: 'POST',
        body: JSON.stringify({
          title: title.trim(),
          location: location.trim(),
          trade: trade.trim() || null,
          priority,
          assignedSubcontractor: assignedSubcontractor.trim() || null,
          dueDate: dueDate || null,
          description: description.trim() || null,
          beforePhotoFileId,
        }),
      });
      setShowForm(false);
      setTitle('');
      setLocation('');
      setTrade('');
      setDescription('');
      setBeforeFile(null);
      await load();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleMarkRectified = async (snag: any) => {
    try {
      await apiFetch(`/snags/${snag.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          title: snag.title,
          description: snag.description,
          location: snag.location,
          trade: snag.trade,
          priority: snag.priority,
          status: 'RECTIFIED',
          assignedToUserId: snag.assignedToUserId,
          assignedSubcontractor: snag.assignedSubcontractor,
          dueDate: snag.dueDate,
          beforePhotoFileId: snag.beforePhotoFileId,
          afterPhotoFileId: snag.afterPhotoFileId,
          rectificationNotes: snag.rectificationNotes || 'Rectified on site',
        }),
      });
      await load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleClose = async (id: string) => {
    try {
      await apiFetch(`/snags/${id}/close`, { method: 'POST' });
      await load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  return (
    <div className="card">
      <div className="top" style={{ marginBottom: 10, gap: 8, flexWrap: 'wrap' }}>
        <h2 style={{ margin: 0 }}>Defects / Snags / NCRs ({snags.length})</h2>
        <span className="sp" />
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} style={{ maxWidth: 140 }}>
          <option value="">All Status</option>
          <option value="OPEN">OPEN</option>
          <option value="IN_PROGRESS">IN_PROGRESS</option>
          <option value="RECTIFIED">RECTIFIED</option>
          <option value="CLOSED">CLOSED</option>
        </select>
        <select value={priorityFilter} onChange={(e) => setPriorityFilter(e.target.value)} style={{ maxWidth: 140 }}>
          <option value="">All Priority</option>
          <option value="LOW">LOW</option>
          <option value="MEDIUM">MEDIUM</option>
          <option value="HIGH">HIGH</option>
          <option value="CRITICAL">CRITICAL</option>
        </select>
        <button className="btn pri sm" onClick={() => setShowForm(!showForm)}>
          + Log Snag / Defect
        </button>
      </div>

      {error && <div className="err">{error}</div>}

      {showForm && (
        <form onSubmit={handleCreate} style={{ marginBottom: 14, paddingBottom: 12, borderBottom: '1px solid var(--line)' }}>
          <div className="grid g3">
            <div>
              <label>Defect Title *</label>
              <input value={title} onChange={(e) => setTitle(e.target.value)} required placeholder="e.g. Water seepage at ceiling" />
            </div>
            <div>
              <label>Location *</label>
              <input value={location} onChange={(e) => setLocation(e.target.value)} required placeholder="e.g. Level 3 Toilet" />
            </div>
            <div>
              <label>Trade</label>
              <input value={trade} onChange={(e) => setTrade(e.target.value)} placeholder="e.g. Plumbing / M&E / Arch" />
            </div>
            <div>
              <label>Priority</label>
              <select value={priority} onChange={(e) => setPriority(e.target.value)}>
                <option value="LOW">LOW</option>
                <option value="MEDIUM">MEDIUM</option>
                <option value="HIGH">HIGH</option>
                <option value="CRITICAL">CRITICAL</option>
              </select>
            </div>
            <div>
              <label>Assigned Subcontractor</label>
              <input value={assignedSubcontractor} onChange={(e) => setAssignedSubcontractor(e.target.value)} />
            </div>
            <div>
              <label>Due Date</label>
              <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
            </div>
          </div>
          <div className="grid g2" style={{ marginTop: 8 }}>
            <div>
              <label>Description</label>
              <input value={description} onChange={(e) => setDescription(e.target.value)} />
            </div>
            <div>
              <label>Before Photo</label>
              <input type="file" accept="image/*" onChange={(e) => setBeforeFile(e.target.files?.[0] || null)} />
            </div>
          </div>
          <div className="top" style={{ marginTop: 8, gap: 8 }}>
            <button type="submit" className="btn pri sm" disabled={saving}>
              {saving ? 'Saving...' : 'Save Snag'}
            </button>
            <button type="button" className="btn sm" onClick={() => setShowForm(false)}>Cancel</button>
          </div>
        </form>
      )}

      <table>
        <thead>
          <tr>
            <th>No.</th>
            <th>Title &amp; Location</th>
            <th>Trade / Subcon</th>
            <th>Priority</th>
            <th>Due</th>
            <th>Status</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {snags.map((s) => (
            <tr key={s.id}>
              <td className="bold">{s.number}</td>
              <td>
                <b>{s.title}</b>
                <div className="small muted">{s.location}</div>
                {s.beforePhotoFileId && (
                  <a
                    href={getFileContentUrl(s.beforePhotoFileId)}
                    target="_blank"
                    rel="noreferrer"
                    className="small"
                  >
                    View Before Photo
                  </a>
                )}
              </td>
              <td className="small">
                {s.trade || '-'}
                {s.assignedSubcontractor ? ` · ${s.assignedSubcontractor}` : ''}
              </td>
              <td>
                <span className={`pill ${s.priority === 'CRITICAL' || s.priority === 'HIGH' ? 'bad' : 'warn'}`}>
                  {s.priority}
                </span>
              </td>
              <td className="small">{s.dueDate || '-'}</td>
              <td>
                <span className={`pill ${s.status === 'CLOSED' ? 'ok' : s.status === 'RECTIFIED' ? 'warn' : 'bad'}`}>
                  {s.status}
                </span>
              </td>
              <td>
                <div style={{ display: 'flex', gap: 4 }}>
                  {(s.status === 'OPEN' || s.status === 'IN_PROGRESS') && (
                    <button className="btn sm" onClick={() => handleMarkRectified(s)}>
                      Rectified
                    </button>
                  )}
                  {!isSiteStaff && s.status !== 'CLOSED' && (
                    <button className="btn pri sm" onClick={() => handleClose(s.id)}>
                      Close
                    </button>
                  )}
                </div>
              </td>
            </tr>
          ))}
          {snags.length === 0 && (
            <tr>
              <td colSpan={7} className="muted">No snags or defects logged for this project.</td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
};
