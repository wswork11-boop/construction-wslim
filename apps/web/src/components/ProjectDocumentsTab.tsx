import React, { useEffect, useState } from 'react';
import { apiFetch, apiUploadFile, getFileContentUrl } from '../lib/api';

interface Props {
  projectId: string;
  isSiteStaff: boolean;
}

export const ProjectDocumentsTab: React.FC<Props> = ({ projectId, isSiteStaff }) => {
  const [subTab, setSubTab] = useState<'drawings' | 'rfis' | 'sis'>('drawings');
  const [error, setError] = useState<string | null>(null);

  // Drawings
  const [drawings, setDrawings] = useState<any[]>([]);
  const [disciplineFilter, setDisciplineFilter] = useState('');
  const [includeSuperseded, setIncludeSuperseded] = useState(false);
  const [showDwgForm, setShowDwgForm] = useState(false);
  const [dwgNumber, setDwgNumber] = useState('');
  const [dwgTitle, setDwgTitle] = useState('');
  const [dwgDiscipline, setDwgDiscipline] = useState('ARCHITECTURAL');
  const [dwgFile, setDwgFile] = useState<File | null>(null);

  // RFIs
  const [rfis, setRfis] = useState<any[]>([]);
  const [showRfiForm, setShowRfiForm] = useState(false);
  const [rfiSubject, setRfiSubject] = useState('');
  const [rfiRaisedTo, setRfiRaisedTo] = useState('');
  const [rfiDueDate, setRfiDueDate] = useState('');
  const [rfiQuestion, setRfiQuestion] = useState('');

  // Site Instructions
  const [sis, setSis] = useState<any[]>([]);
  const [showSiForm, setShowSiForm] = useState(false);
  const [siType, setSiType] = useState('AI');
  const [siRef, setSiRef] = useState('');
  const [siSubject, setSiSubject] = useState('');
  const [siIssuedBy, setSiIssuedBy] = useState('');
  const [siDesc, setSiDesc] = useState('');
  const [siCostImpact, setSiCostImpact] = useState(false);
  const [siTimeImpact, setSiTimeImpact] = useState(false);

  const loadDrawings = async () => {
    try {
      const params = new URLSearchParams();
      if (disciplineFilter) params.set('discipline', disciplineFilter);
      if (includeSuperseded) params.set('includeSuperseded', 'true');
      const res = await apiFetch(`/projects/${projectId}/drawings?${params.toString()}`);
      setDrawings(res.items || []);
    } catch (err: any) {
      setError(err.message);
    }
  };

  const loadRfisAndSis = async () => {
    if (isSiteStaff) return;
    try {
      const [rRes, sRes] = await Promise.all([
        apiFetch(`/projects/${projectId}/rfis`).catch(() => ({ items: [] })),
        apiFetch(`/projects/${projectId}/site-instructions`).catch(() => ({ items: [] })),
      ]);
      setRfis(rRes.items || []);
      setSis(sRes.items || []);
    } catch (err: any) {
      setError(err.message);
    }
  };

  useEffect(() => {
    loadDrawings();
  }, [projectId, disciplineFilter, includeSuperseded]);

  useEffect(() => {
    loadRfisAndSis();
  }, [projectId, isSiteStaff]);

  const handleUploadDrawing = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dwgFile) {
      setError('Please select a drawing PDF or image');
      return;
    }
    setError(null);
    try {
      const uploaded = await apiUploadFile(dwgFile, 'PROJECT_DRAWING');
      await apiFetch(`/projects/${projectId}/drawings`, {
        method: 'POST',
        body: JSON.stringify({
          drawingNumber: dwgNumber.trim(),
          title: dwgTitle.trim(),
          discipline: dwgDiscipline,
          fileId: uploaded.fileId,
        }),
      });
      setShowDwgForm(false);
      setDwgNumber('');
      setDwgTitle('');
      setDwgFile(null);
      await loadDrawings();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleReviseDrawing = async (dwg: any, file: File) => {
    setError(null);
    try {
      const uploaded = await apiUploadFile(file, 'PROJECT_DRAWING');
      await apiFetch(`/drawings/${dwg.id}/revise`, {
        method: 'POST',
        body: JSON.stringify({ fileId: uploaded.fileId }),
      });
      await loadDrawings();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleCreateRfi = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await apiFetch(`/projects/${projectId}/rfis`, {
        method: 'POST',
        body: JSON.stringify({
          subject: rfiSubject.trim(),
          raisedTo: rfiRaisedTo.trim(),
          dueDate: rfiDueDate || null,
          question: rfiQuestion.trim(),
        }),
      });
      setShowRfiForm(false);
      setRfiSubject('');
      setRfiRaisedTo('');
      setRfiQuestion('');
      await loadRfisAndSis();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleAnswerRfi = async (rfi: any) => {
    const response = window.prompt('Record consultant/client response:', rfi.response || '');
    if (response === null) return;
    try {
      await apiFetch(`/rfis/${rfi.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          subject: rfi.subject,
          question: rfi.question,
          raisedTo: rfi.raisedTo,
          dueDate: rfi.dueDate,
          response,
          status: 'ANSWERED',
        }),
      });
      await loadRfisAndSis();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleCreateSi = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await apiFetch(`/projects/${projectId}/site-instructions`, {
        method: 'POST',
        body: JSON.stringify({
          instructionType: siType,
          referenceNo: siRef.trim() || null,
          subject: siSubject.trim(),
          issuedBy: siIssuedBy.trim(),
          description: siDesc.trim(),
          hasCostImpact: siCostImpact,
          hasTimeImpact: siTimeImpact,
        }),
      });
      setShowSiForm(false);
      setSiRef('');
      setSiSubject('');
      setSiIssuedBy('');
      setSiDesc('');
      setSiCostImpact(false);
      setSiTimeImpact(false);
      await loadRfisAndSis();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const todayStr = new Date().toISOString().slice(0, 10);

  return (
    <div>
      {error && <div className="err">{error}</div>}
      <div className="top" style={{ marginBottom: 12, gap: 8 }}>
        <button
          className={`btn sm ${subTab === 'drawings' ? 'pri' : ''}`}
          onClick={() => setSubTab('drawings')}
        >
          Drawing Register ({drawings.length})
        </button>
        {!isSiteStaff && (
          <>
            <button
              className={`btn sm ${subTab === 'rfis' ? 'pri' : ''}`}
              onClick={() => setSubTab('rfis')}
            >
              RFIs ({rfis.length})
            </button>
            <button
              className={`btn sm ${subTab === 'sis' ? 'pri' : ''}`}
              onClick={() => setSubTab('sis')}
            >
              Site Instructions ({sis.length})
            </button>
          </>
        )}
      </div>

      {subTab === 'drawings' && (
        <div className="card">
          <div className="top" style={{ marginBottom: 10, gap: 8, flexWrap: 'wrap' }}>
            <h2 style={{ margin: 0 }}>Drawing Register</h2>
            <span className="sp" />
            <select
              value={disciplineFilter}
              onChange={(e) => setDisciplineFilter(e.target.value)}
              style={{ maxWidth: 160 }}
            >
              <option value="">All Disciplines</option>
              <option value="ARCHITECTURAL">Architectural</option>
              <option value="STRUCTURAL">Structural</option>
              <option value="CIVIL">Civil</option>
              <option value="MEP">M&amp;E (MEP)</option>
              <option value="LANDSCAPE">Landscape</option>
              <option value="OTHER">Other</option>
            </select>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, margin: 0 }}>
              <input
                type="checkbox"
                checked={includeSuperseded}
                onChange={(e) => setIncludeSuperseded(e.target.checked)}
                style={{ width: 'auto' }}
              />
              Show superseded
            </label>
            {!isSiteStaff && (
              <button className="btn pri sm" onClick={() => setShowDwgForm(!showDwgForm)}>
                + Upload Drawing
              </button>
            )}
          </div>

          {showDwgForm && !isSiteStaff && (
            <form onSubmit={handleUploadDrawing} style={{ marginBottom: 14, paddingBottom: 12, borderBottom: '1px solid var(--line)' }}>
              <div className="grid g4">
                <div>
                  <label>Drawing No. *</label>
                  <input value={dwgNumber} onChange={(e) => setDwgNumber(e.target.value)} required placeholder="e.g. A-101" />
                </div>
                <div>
                  <label>Title *</label>
                  <input value={dwgTitle} onChange={(e) => setDwgTitle(e.target.value)} required placeholder="Ground Floor Plan" />
                </div>
                <div>
                  <label>Discipline</label>
                  <select value={dwgDiscipline} onChange={(e) => setDwgDiscipline(e.target.value)}>
                    <option value="ARCHITECTURAL">ARCHITECTURAL</option>
                    <option value="STRUCTURAL">STRUCTURAL</option>
                    <option value="CIVIL">CIVIL</option>
                    <option value="MEP">MEP</option>
                    <option value="LANDSCAPE">LANDSCAPE</option>
                    <option value="OTHER">OTHER</option>
                  </select>
                </div>
                <div>
                  <label>PDF / Image File *</label>
                  <input type="file" accept=".pdf,image/*" onChange={(e) => setDwgFile(e.target.files?.[0] || null)} required />
                </div>
              </div>
              <div className="top" style={{ marginTop: 8, gap: 8 }}>
                <button type="submit" className="btn pri sm">Upload Rev 0</button>
                <button type="button" className="btn sm" onClick={() => setShowDwgForm(false)}>Cancel</button>
              </div>
            </form>
          )}

          <table>
            <thead>
              <tr>
                <th>Drawing No.</th>
                <th>Title</th>
                <th>Discipline</th>
                <th>Revision</th>
                <th>Status</th>
                <th>Issue Date</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {drawings.map((d) => (
                <tr key={d.id} style={{ opacity: d.status === 'SUPERSEDED' ? 0.6 : 1 }}>
                  <td className="bold">{d.drawingNumber}</td>
                  <td>{d.title}</td>
                  <td><span className="pill">{d.discipline}</span></td>
                  <td className="bold">{d.revisionLabel}</td>
                  <td>
                    <span className={`pill ${d.status === 'FOR_CONSTRUCTION' ? 'ok' : d.status === 'SUPERSEDED' ? 'bad' : 'warn'}`}>
                      {d.status}
                    </span>
                  </td>
                  <td className="small">{d.issueDate}</td>
                  <td>
                    <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                      <a
                        href={getFileContentUrl(d.fileId)}
                        target="_blank"
                        rel="noreferrer"
                        className="btn sm"
                      >
                        Download
                      </a>
                      {!isSiteStaff && d.status !== 'SUPERSEDED' && (
                        <label className="btn sm" style={{ margin: 0, cursor: 'pointer' }}>
                          Upload Rev
                          <input
                            type="file"
                            accept=".pdf,image/*"
                            style={{ display: 'none' }}
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              if (f) handleReviseDrawing(d, f);
                            }}
                          />
                        </label>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {drawings.length === 0 && (
                <tr>
                  <td colSpan={7} className="muted">No drawings uploaded yet.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {subTab === 'rfis' && !isSiteStaff && (
        <div className="card">
          <div className="top" style={{ marginBottom: 10 }}>
            <h2 style={{ margin: 0 }}>Requests for Information (RFIs)</h2>
            <span className="sp" />
            <button className="btn pri sm" onClick={() => setShowRfiForm(!showRfiForm)}>
              + New RFI
            </button>
          </div>
          {showRfiForm && (
            <form onSubmit={handleCreateRfi} style={{ marginBottom: 14, paddingBottom: 12, borderBottom: '1px solid var(--line)' }}>
              <div className="grid g3">
                <div>
                  <label>Subject *</label>
                  <input value={rfiSubject} onChange={(e) => setRfiSubject(e.target.value)} required />
                </div>
                <div>
                  <label>Raised To (Consultant / Client) *</label>
                  <input value={rfiRaisedTo} onChange={(e) => setRfiRaisedTo(e.target.value)} required placeholder="e.g. C&S Consultant" />
                </div>
                <div>
                  <label>Due Date</label>
                  <input type="date" value={rfiDueDate} onChange={(e) => setRfiDueDate(e.target.value)} />
                </div>
              </div>
              <div style={{ marginTop: 8 }}>
                <label>Question / Clarification Needed *</label>
                <textarea rows={2} value={rfiQuestion} onChange={(e) => setRfiQuestion(e.target.value)} required />
              </div>
              <div className="top" style={{ marginTop: 8, gap: 8 }}>
                <button type="submit" className="btn pri sm">Submit RFI</button>
                <button type="button" className="btn sm" onClick={() => setShowRfiForm(false)}>Cancel</button>
              </div>
            </form>
          )}
          <table>
            <thead>
              <tr>
                <th>RFI No.</th>
                <th>Subject &amp; Question</th>
                <th>Raised To</th>
                <th>Due</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {rfis.map((r) => {
                const overdue = r.status === 'OPEN' && r.dueDate && r.dueDate < todayStr;
                return (
                  <tr key={r.id}>
                    <td className="bold">{r.number}</td>
                    <td>
                      <b>{r.subject}</b>
                      <div className="small muted">{r.question}</div>
                      {r.response && <div className="small" style={{ color: '#145a32' }}>Response: {r.response}</div>}
                    </td>
                    <td>{r.raisedTo}</td>
                    <td className="small" style={{ color: overdue ? '#b91c1c' : undefined }}>
                      {r.dueDate || '-'} {overdue ? '(OVERDUE)' : ''}
                    </td>
                    <td><span className={`pill ${r.status === 'OPEN' ? 'warn' : 'ok'}`}>{r.status}</span></td>
                    <td>
                      {r.status !== 'CLOSED' && (
                        <button className="btn sm" onClick={() => handleAnswerRfi(r)}>
                          Record Response
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
              {rfis.length === 0 && (
                <tr><td colSpan={6} className="muted">No RFIs raised yet.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {subTab === 'sis' && !isSiteStaff && (
        <div className="card">
          <div className="top" style={{ marginBottom: 10 }}>
            <h2 style={{ margin: 0 }}>Site Instructions (AI / CVI / EI)</h2>
            <span className="sp" />
            <button className="btn pri sm" onClick={() => setShowSiForm(!showSiForm)}>
              + Log Instruction
            </button>
          </div>
          {showSiForm && (
            <form onSubmit={handleCreateSi} style={{ marginBottom: 14, paddingBottom: 12, borderBottom: '1px solid var(--line)' }}>
              <div className="grid g4">
                <div>
                  <label>Type</label>
                  <select value={siType} onChange={(e) => setSiType(e.target.value)}>
                    <option value="AI">AI (Architect&apos;s Instruction)</option>
                    <option value="CVI">CVI (Confirmation of Verbal)</option>
                    <option value="EI">EI (Engineer&apos;s Instruction)</option>
                    <option value="CLIENT">CLIENT</option>
                  </select>
                </div>
                <div>
                  <label>External Ref No.</label>
                  <input value={siRef} onChange={(e) => setSiRef(e.target.value)} placeholder="e.g. AI-012" />
                </div>
                <div>
                  <label>Issued By *</label>
                  <input value={siIssuedBy} onChange={(e) => setSiIssuedBy(e.target.value)} required placeholder="e.g. Ar. Lim" />
                </div>
                <div>
                  <label>Subject *</label>
                  <input value={siSubject} onChange={(e) => setSiSubject(e.target.value)} required />
                </div>
              </div>
              <div style={{ marginTop: 8 }}>
                <label>Description *</label>
                <textarea rows={2} value={siDesc} onChange={(e) => setSiDesc(e.target.value)} required />
              </div>
              <div className="top" style={{ marginTop: 8, gap: 14 }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 6, margin: 0 }}>
                  <input type="checkbox" checked={siCostImpact} onChange={(e) => setSiCostImpact(e.target.checked)} style={{ width: 'auto' }} />
                  Has Cost Impact (VO)
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: 6, margin: 0 }}>
                  <input type="checkbox" checked={siTimeImpact} onChange={(e) => setSiTimeImpact(e.target.checked)} style={{ width: 'auto' }} />
                  Has Time Impact (EOT)
                </label>
                <span className="sp" />
                <button type="submit" className="btn pri sm">Save Instruction</button>
                <button type="button" className="btn sm" onClick={() => setShowSiForm(false)}>Cancel</button>
              </div>
            </form>
          )}
          <table>
            <thead>
              <tr>
                <th>No.</th>
                <th>Type / Ref</th>
                <th>Subject &amp; Description</th>
                <th>Issued By / Date</th>
                <th>Impact</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {sis.map((si) => (
                <tr key={si.id}>
                  <td className="bold">{si.number}</td>
                  <td>
                    <span className="pill">{si.instructionType}</span>
                    {si.referenceNo && <div className="small muted">{si.referenceNo}</div>}
                  </td>
                  <td>
                    <b>{si.subject}</b>
                    <div className="small muted">{si.description}</div>
                  </td>
                  <td className="small">
                    {si.issuedBy}
                    <div className="muted">{si.issuedDate}</div>
                  </td>
                  <td>
                    {si.hasCostImpact && <span className="pill bad" style={{ marginRight: 4 }}>COST (VO)</span>}
                    {si.hasTimeImpact && <span className="pill warn">TIME (EOT)</span>}
                    {!si.hasCostImpact && !si.hasTimeImpact && <span className="muted small">None</span>}
                  </td>
                  <td><span className="pill">{si.status}</span></td>
                </tr>
              ))}
              {sis.length === 0 && (
                <tr><td colSpan={6} className="muted">No site instructions logged yet.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
