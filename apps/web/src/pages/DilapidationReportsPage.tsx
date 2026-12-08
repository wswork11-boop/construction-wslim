import React, { useEffect, useState } from 'react';
import { DilapidationCondition, Role } from '@construction/shared';
import { apiDownload, apiFetch, apiUploadFile, getFileContentUrl } from '../lib/api';
import { authStore } from '../lib/auth';
import { activeProjectStore } from '../lib/active-project';

interface DilapidationFormItem {
  location: string;
  element: string;
  condition: DilapidationCondition;
  description: string;
  photoFileId: string | null;
}

const CONDITION_LABELS: Record<string, string> = {
  GOOD: 'Good / No Defect',
  MINOR_DEFECT: 'Minor Defect',
  MODERATE_DEFECT: 'Moderate Defect',
  SEVERE_DEFECT: 'Severe Defect',
};

const CONDITION_PILL: Record<string, string> = {
  GOOD: 'ok',
  MINOR_DEFECT: 'info',
  MODERATE_DEFECT: 'warn',
  SEVERE_DEFECT: 'bad',
};

function getKlTodayYmd(): string {
  const now = new Date();
  const klMs = now.getTime() + 8 * 60 * 60 * 1000;
  return new Date(klMs).toISOString().slice(0, 10);
}

export const DilapidationReportsPage: React.FC = () => {
  const { user } = authStore.getState();
  const canFinalize =
    user?.role === Role.OWNER ||
    user?.role === Role.OFFICE ||
    user?.role === Role.PROJECT_MANAGER;

  const [projects, setProjects] = useState<any[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState(activeProjectStore.getProjectId());
  const [activeCompanyId, setActiveCompanyId] = useState(activeProjectStore.getCompanyId());
  const [reports, setReports] = useState<any[]>([]);
  const [selectedReport, setSelectedReport] = useState<any>(null);
  const [generatedMessage, setGeneratedMessage] = useState<string | null>(null);
  const [generatingNumber, setGeneratingNumber] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Create / Edit Form
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [surveyDate, setSurveyDate] = useState(getKlTodayYmd());
  const [title, setTitle] = useState('');
  const [propertyAddress, setPropertyAddress] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [ownerContact, setOwnerContact] = useState('');
  const [summary, setSummary] = useState('');
  const [items, setItems] = useState<DilapidationFormItem[]>([
    {
      location: 'Living Room - North Wall',
      element: 'Brickwall & Plaster',
      condition: DilapidationCondition.MINOR_DEFECT,
      description: '',
      photoFileId: null,
    },
  ]);
  const [uploadingIdx, setUploadingIdx] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    return activeProjectStore.subscribe(() => {
      const nextProj = activeProjectStore.getProjectId();
      const nextComp = activeProjectStore.getCompanyId();
      setActiveCompanyId(nextComp);
      if (nextProj) setSelectedProjectId(nextProj);
    });
  }, []);

  useEffect(() => {
    const params = new URLSearchParams({ pageSize: '100' });
    if (activeCompanyId) params.set('companyId', activeCompanyId);
    apiFetch(`/projects?${params.toString()}`)
      .then((res) => {
        const list = res.items || [];
        setProjects(list);
        if (selectedProjectId && !list.some((p: any) => p.id === selectedProjectId)) {
          setSelectedProjectId(list[0]?.id || '');
        } else if (!selectedProjectId && list[0]) {
          setSelectedProjectId(list[0].id);
        }
      })
      .catch(() => {});
  }, [activeCompanyId]);

  const loadReports = async (projId = selectedProjectId) => {
    try {
      const params = new URLSearchParams({ pageSize: '100' });
      if (projId) params.set('projectId', projId);
      else if (activeCompanyId) params.set('companyId', activeCompanyId);
      const res = await apiFetch(`/dilapidation-reports?${params.toString()}`);
      const list = res.items || [];
      setReports(list);
      if (list.length > 0) {
        setSelectedReport((prev: any) =>
          prev && list.some((r: any) => r.id === prev.id)
            ? list.find((r: any) => r.id === prev.id)
            : list[0],
        );
      } else {
        setSelectedReport(null);
      }
    } catch (err: any) {
      setError(err.message);
    }
  };

  useEffect(() => {
    loadReports(selectedProjectId);
  }, [selectedProjectId, activeCompanyId]);

  const openNewForm = () => {
    setEditingId(null);
    setSurveyDate(getKlTodayYmd());
    setTitle('');
    setPropertyAddress('');
    setOwnerName('');
    setOwnerContact('');
    setSummary('');
    setItems([
      {
        location: 'Front Elevation / Facade',
        element: 'Wall & Plaster',
        condition: DilapidationCondition.MINOR_DEFECT,
        description: '',
        photoFileId: null,
      },
    ]);
    setShowForm(true);
  };

  const openEditForm = (dr: any) => {
    setEditingId(dr.id);
    setSurveyDate(dr.surveyDate || getKlTodayYmd());
    setTitle(dr.title || '');
    setPropertyAddress(dr.propertyAddress || '');
    setOwnerName(dr.ownerName || '');
    setOwnerContact(dr.ownerContact || '');
    setSummary(dr.summary || '');
    setItems(
      (dr.items || []).map((it: any) => ({
        location: it.location || '',
        element: it.element || '',
        condition: it.condition || DilapidationCondition.MINOR_DEFECT,
        description: it.description || '',
        photoFileId: it.photoFileId || null,
      })),
    );
    setShowForm(true);
  };

  const handlePhotoUpload = async (idx: number, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingIdx(idx);
    setError(null);
    try {
      const uploaded = await apiUploadFile(file, 'DAILY_REPORT_PHOTO');
      setItems((prev) => {
        const next = [...prev];
        next[idx] = { ...next[idx], photoFileId: uploaded.fileId };
        return next;
      });
    } catch (err: any) {
      setError(err.message);
    } finally {
      setUploadingIdx(null);
      e.target.value = '';
    }
  };

  const handleQuickGenerate = async () => {
    if (!selectedProjectId) {
      setError('Please select a project first.');
      return;
    }
    setGeneratingNumber(true);
    setError(null);
    setGeneratedMessage(null);
    try {
      const created = await apiFetch(`/projects/${selectedProjectId}/dilapidation-reports`, {
        method: 'POST',
        body: JSON.stringify({ items: [] }),
      });
      await loadReports(selectedProjectId);
      setSelectedReport(created);
      setGeneratedMessage(`Generated Report Number: ${created.number}`);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setGeneratingNumber(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProjectId) {
      setError('Please select a project first.');
      return;
    }
    setSaving(true);
    setError(null);
    setGeneratedMessage(null);
    try {
      const payload = {
        surveyDate,
        title: title.trim() || null,
        propertyAddress: propertyAddress.trim() || null,
        ownerName: ownerName.trim() || null,
        ownerContact: ownerContact.trim() || null,
        summary: summary.trim() || null,
        items: items
          .filter((it) => it.location.trim() && it.description.trim())
          .map((it) => ({
            location: it.location,
            element: it.element.trim() || null,
            condition: it.condition,
            description: it.description,
            photoFileId: it.photoFileId || null,
          })),
      };

      const saved = editingId
        ? await apiFetch(`/dilapidation-reports/${editingId}`, {
            method: 'PUT',
            body: JSON.stringify(payload),
          })
        : await apiFetch(`/projects/${selectedProjectId}/dilapidation-reports`, {
            method: 'POST',
            body: JSON.stringify(payload),
          });

      setShowForm(false);
      await loadReports(selectedProjectId);
      setSelectedReport(saved);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleFinalize = async (id: string) => {
    try {
      const updated = await apiFetch(`/dilapidation-reports/${id}/finalize`, {
        method: 'POST',
      });
      await loadReports(selectedProjectId);
      setSelectedReport(updated);
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleRevise = async (id: string) => {
    try {
      const revised = await apiFetch(`/dilapidation-reports/${id}/revise`, {
        method: 'POST',
      });
      await loadReports(selectedProjectId);
      setSelectedReport(revised);
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleDownloadPdf = (dr: any) => {
    apiDownload(`/dilapidation-reports/${dr.id}/pdf`, `${dr.number}.pdf`).catch((err) =>
      setError(err.message),
    );
  };

  return (
    <div>
      <div className="top">
        <h1>Dilapidation Reports</h1>
        <span className="sp" />
        <select
          style={{ width: 280 }}
          value={selectedProjectId}
          onChange={(e) => setSelectedProjectId(e.target.value)}
        >
          <option value="">All Projects</option>
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.code} &middot; {p.name}
            </option>
          ))}
        </select>
        <button
          className="btn pri"
          onClick={handleQuickGenerate}
          disabled={!selectedProjectId || generatingNumber}
        >
          {generatingNumber ? 'Generating...' : '+ Generate Report Number'}
        </button>
        <button
          className="btn"
          onClick={() => (showForm ? setShowForm(false) : openNewForm())}
          disabled={!selectedProjectId && !showForm}
        >
          {showForm ? 'Close form' : '+ Full Survey Form'}
        </button>
      </div>

      {error && <div className="error-banner">{error}</div>}
      {generatedMessage && (
        <div className="card" style={{ background: 'var(--ok-soft)', color: 'var(--ok)', fontWeight: 600 }}>
          {generatedMessage}
        </div>
      )}

      {showForm && (
        <div className="card">
          <h2>{editingId ? 'Edit Dilapidation Report' : 'New Dilapidation Survey Report'}</h2>
          <form onSubmit={handleSave}>
            <div className="grid g3" style={{ gap: 10 }}>
              <div>
                <label>Survey Date</label>
                <input
                  type="date"
                  required
                  value={surveyDate}
                  onChange={(e) => setSurveyDate(e.target.value)}
                />
              </div>
              <div style={{ gridColumn: '2 / span 2' }}>
                <label>Report Title (Optional)</label>
                <input
                  placeholder="e.g. Pre-Construction Dilapidation Survey - Lot 12 (leave blank to auto-name)"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                />
              </div>
              <div>
                <label>Property / Unit Address</label>
                <input
                  placeholder="e.g. No. 14, Jalan Industri 2..."
                  value={propertyAddress}
                  onChange={(e) => setPropertyAddress(e.target.value)}
                />
              </div>
              <div>
                <label>Property Owner / Occupant Name</label>
                <input
                  placeholder="e.g. Encik Ahmad / Syarikat ABC"
                  value={ownerName}
                  onChange={(e) => setOwnerName(e.target.value)}
                />
              </div>
              <div>
                <label>Owner Contact No.</label>
                <input
                  placeholder="e.g. 012-3456789"
                  value={ownerContact}
                  onChange={(e) => setOwnerContact(e.target.value)}
                />
              </div>
            </div>

            <div style={{ marginTop: 10 }}>
              <label>Overall Summary / Remarks (Optional)</label>
              <textarea
                rows={2}
                placeholder="General condition of structure before works commence..."
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
              />
            </div>

            <div style={{ marginTop: 14 }}>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginBottom: 8,
                }}
              >
                <label style={{ margin: 0, fontWeight: 600, color: 'var(--text)' }}>
                  Defect &amp; Condition Items ({items.length})
                </label>
                <button
                  type="button"
                  className="btn sm"
                  onClick={() =>
                    setItems((prev) => [
                      ...prev,
                      {
                        location: '',
                        element: '',
                        condition: DilapidationCondition.MINOR_DEFECT,
                        description: '',
                        photoFileId: null,
                      },
                    ])
                  }
                >
                  + Add Location / Item
                </button>
              </div>

              {items.map((it, idx) => (
                <div
                  key={idx}
                  className="card"
                  style={{ padding: 12, marginBottom: 10, background: '#fafbfc' }}
                >
                  <div className="grid g4" style={{ gap: 8 }}>
                    <div>
                      <label>Area / Location #{idx + 1}</label>
                      <input
                        placeholder="e.g. Master Bedroom - East Wall"
                        value={it.location}
                        onChange={(e) => {
                          const next = [...items];
                          next[idx] = { ...next[idx], location: e.target.value };
                          setItems(next);
                        }}
                      />
                    </div>
                    <div>
                      <label>Building Element</label>
                      <input
                        placeholder="e.g. Brickwall, Floor Tiles, Ceiling"
                        value={it.element}
                        onChange={(e) => {
                          const next = [...items];
                          next[idx] = { ...next[idx], element: e.target.value };
                          setItems(next);
                        }}
                      />
                    </div>
                    <div>
                      <label>Condition Severity</label>
                      <select
                        value={it.condition}
                        onChange={(e) => {
                          const next = [...items];
                          next[idx] = {
                            ...next[idx],
                            condition: e.target.value as DilapidationCondition,
                          };
                          setItems(next);
                        }}
                      >
                        {Object.entries(CONDITION_LABELS).map(([k, label]) => (
                          <option key={k} value={k}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label>Photo (stored in S3 / R2)</label>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        disabled={uploadingIdx === idx}
                        onChange={(e) => handlePhotoUpload(idx, e)}
                      />
                      {uploadingIdx === idx && <span className="small muted">Uploading...</span>}
                      {it.photoFileId && (
                        <div style={{ marginTop: 4 }}>
                          <img
                            src={getFileContentUrl(it.photoFileId)}
                            alt={`Item ${idx + 1}`}
                            style={{ height: 50, borderRadius: 4, objectFit: 'cover' }}
                          />
                        </div>
                      )}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 8, marginTop: 8, alignItems: 'flex-end' }}>
                    <div style={{ flex: 1 }}>
                      <label>Observation / Defect Description</label>
                      <input
                        placeholder="e.g. Diagonal hairline crack approx. 350mm long above window lintel"
                        value={it.description}
                        onChange={(e) => {
                          const next = [...items];
                          next[idx] = { ...next[idx], description: e.target.value };
                          setItems(next);
                        }}
                      />
                    </div>
                    {items.length > 1 && (
                      <button
                        type="button"
                        className="btn sm"
                        onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))}
                      >
                        Remove
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
              <button
                type="submit"
                className="btn pri"
                disabled={saving || uploadingIdx !== null}
              >
                {saving ? 'Saving...' : 'Save Dilapidation Report'}
              </button>
              <button type="button" className="btn" onClick={() => setShowForm(false)}>
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}

      <div className="split split-left">
        <div className="card">
          <h2>Saved Surveys ({reports.length})</h2>
          {reports.map((dr) => (
            <div
              key={dr.id}
              onClick={() => setSelectedReport(dr)}
              style={{
                padding: '10px',
                borderBottom: '1px solid var(--line)',
                cursor: 'pointer',
                background: selectedReport?.id === dr.id ? 'var(--brand-soft)' : 'transparent',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <b>{dr.number}</b>
                <span className={`pill ${dr.status === 'FINAL' ? 'ok' : 'warn'}`}>
                  {dr.status}
                </span>
              </div>
              <div className="small" style={{ marginTop: 2 }}>
                {dr.title}
              </div>
              <div className="small muted">
                {dr.surveyDate} &middot; {dr.items?.length || 0} items
              </div>
            </div>
          ))}
          {reports.length === 0 && (
            <p className="muted">No dilapidation reports recorded yet.</p>
          )}
        </div>

        <div className="card">
          {!selectedReport ? (
            <p className="muted">Select a dilapidation report to view details.</p>
          ) : (
            <>
              <div className="top" style={{ marginBottom: 8 }}>
                <div>
                  <h2 style={{ margin: 0 }}>
                    {selectedReport.number} &middot; {selectedReport.title}
                  </h2>
                  <div className="small muted">
                    Project: {selectedReport.project?.code} {selectedReport.project?.name} &middot;{' '}
                    Survey Date: {selectedReport.surveyDate} &middot; Surveyor:{' '}
                    {selectedReport.surveyor?.name || '-'}
                  </div>
                </div>
                <span className="sp" />
                <button
                  className="btn sm"
                  onClick={() => handleDownloadPdf(selectedReport)}
                >
                  Download PDF
                </button>
                <button
                  className="btn sm"
                  onClick={() => handleRevise(selectedReport.id)}
                >
                  Revise (Rev A/B...)
                </button>
                {selectedReport.status === 'DRAFT' && (
                  <>
                    <button
                      className="btn sm"
                      onClick={() => openEditForm(selectedReport)}
                    >
                      Edit
                    </button>
                    {canFinalize && (
                      <button
                        className="btn pri sm"
                        onClick={() => handleFinalize(selectedReport.id)}
                      >
                        Finalize
                      </button>
                    )}
                  </>
                )}
              </div>

              <div className="grid g3" style={{ gap: 10, marginBottom: 12 }}>
                <div>
                  <div className="small muted">Property Address</div>
                  <div>{selectedReport.propertyAddress || '-'}</div>
                </div>
                <div>
                  <div className="small muted">Owner / Occupant</div>
                  <div>{selectedReport.ownerName || '-'}</div>
                </div>
                <div>
                  <div className="small muted">Contact</div>
                  <div>{selectedReport.ownerContact || '-'}</div>
                </div>
              </div>

              {selectedReport.summary && (
                <p>
                  <b>Summary:</b> {selectedReport.summary}
                </p>
              )}

              <table>
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Location / Element</th>
                    <th>Condition</th>
                    <th>Observations</th>
                    <th>Photo</th>
                  </tr>
                </thead>
                <tbody>
                  {(selectedReport.items || []).map((it: any, idx: number) => (
                    <tr key={it.id || idx}>
                      <td>{idx + 1}</td>
                      <td>
                        <div className="bold">{it.location}</div>
                        {it.element && <div className="small muted">{it.element}</div>}
                      </td>
                      <td>
                        <span className={`pill ${CONDITION_PILL[it.condition] || ''}`}>
                          {CONDITION_LABELS[it.condition] || it.condition}
                        </span>
                      </td>
                      <td>{it.description}</td>
                      <td>
                        {it.photoFileId ? (
                          <a
                            href={getFileContentUrl(it.photoFileId)}
                            target="_blank"
                            rel="noreferrer"
                          >
                            <img
                              src={getFileContentUrl(it.photoFileId)}
                              alt={it.location}
                              style={{
                                width: 64,
                                height: 48,
                                objectFit: 'cover',
                                borderRadius: 4,
                              }}
                            />
                          </a>
                        ) : (
                          <span className="small muted">-</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
