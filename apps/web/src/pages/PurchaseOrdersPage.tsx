import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  ExpenseCategory,
  formatMoney,
  formatQuantity,
  PurchaseOrderStatus,
  Role,
} from '@construction/shared';
import { apiDownload, apiFetch } from '../lib/api';
import { authStore } from '../lib/auth';
import { activeProjectStore } from '../lib/active-project';

const CATEGORY_LABELS: Record<string, string> = {
  MATERIALS: 'Materials & Hardware',
  SUBCONTRACTOR: 'Subcontractor',
  TOOLS_EQUIPMENT: 'Tools & Equipment',
  LABOUR: 'Direct Labour',
  TRANSPORT: 'Transport & Delivery',
  SITE_PETTY_CASH: 'Site Petty Cash',
  OFFICE_OVERHEAD: 'Office Overhead',
  OTHER: 'Other',
};

interface PoItemDraft {
  description: string;
  unit: string;
  quantity: string;
  unitPrice: string;
}

export const PurchaseOrdersPage: React.FC = () => {
  const { user } = authStore.getState();
  const isOwnerOrOffice = user?.role === Role.OWNER || user?.role === Role.OFFICE;
  const [searchParams] = useSearchParams();
  const today = new Date().toISOString().slice(0, 10);

  const [pos, setPos] = useState<any[]>([]);
  const [selectedPo, setSelectedPo] = useState<any | null>(null);
  const [projects, setProjects] = useState<any[]>([]);
  const [companies, setCompanies] = useState<any[]>([]);
  const [vendors, setVendors] = useState<any[]>([]);
  const [taxRates, setTaxRates] = useState<any[]>([]);

  // Filters
  const [q, setQ] = useState('');
  const [companyIdFilter, setCompanyIdFilter] = useState(activeProjectStore.getCompanyId());
  const [projectIdFilter, setProjectIdFilter] = useState(
    searchParams.get('projectId') || activeProjectStore.getProjectId(),
  );
  const [statusFilter, setStatusFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');

  // Form
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [companyId, setCompanyId] = useState(activeProjectStore.getCompanyId());
  const [projectId, setProjectId] = useState(
    searchParams.get('projectId') || activeProjectStore.getProjectId(),
  );
  const [category, setCategory] = useState<string>(ExpenseCategory.MATERIALS);
  const [orderDate, setOrderDate] = useState(today);
  const [expectedDeliveryDate, setExpectedDeliveryDate] = useState('');
  const [vendorId, setVendorId] = useState('');
  const [vendorName, setVendorName] = useState('');
  const [vendorContact, setVendorContact] = useState('');
  const [vendorAddress, setVendorAddress] = useState('');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [taxRateId, setTaxRateId] = useState('');
  const [notes, setNotes] = useState('');
  const [items, setItems] = useState<PoItemDraft[]>([
    { description: '', unit: 'nos', quantity: '1.000', unitPrice: '0.00' },
  ]);

  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    return activeProjectStore.subscribe(() => {
      const nextComp = activeProjectStore.getCompanyId();
      const nextProj = activeProjectStore.getProjectId();
      setCompanyIdFilter(nextComp);
      if (nextComp) setCompanyId(nextComp);
      setProjectIdFilter(nextProj);
      if (nextProj) setProjectId(nextProj);
    });
  }, []);

  const loadLookups = async () => {
    try {
      const [cRes, pRes, tRes, vRes] = await Promise.all([
        apiFetch('/companies').catch(() => ({ items: [] })),
        apiFetch('/projects?pageSize=100').catch(() => ({ items: [] })),
        apiFetch('/tax-rates').catch(() => ({ items: [] })),
        apiFetch('/vendors?isActive=true&pageSize=100').catch(() => ({ items: [] })),
      ]);
      const compItems = cRes.items || [];
      setCompanies(compItems);
      setProjects(pRes.items || []);
      setTaxRates((tRes.items || []).filter((t: any) => t.isActive !== false));
      setVendors(vRes.items || []);
      if (!companyId && compItems.length > 0) {
        const def = compItems.find((c: any) => c.isDefault) || compItems[0];
        setCompanyId(def.id);
      }
    } catch {
      // ignore
    }
  };

  const loadPos = async (
    overrides?: {
      companyId?: string;
      projectId?: string;
      status?: string;
      category?: string;
      selectId?: string;
    },
  ) => {
    try {
      const effCompany = overrides?.companyId !== undefined ? overrides.companyId : companyIdFilter;
      const effProject = overrides?.projectId !== undefined ? overrides.projectId : projectIdFilter;
      const effStatus = overrides?.status !== undefined ? overrides.status : statusFilter;
      const effCategory = overrides?.category !== undefined ? overrides.category : categoryFilter;

      const params = new URLSearchParams({ pageSize: '100' });
      if (effCompany) params.set('companyId', effCompany);
      if (effProject) params.set('projectId', effProject);
      if (effStatus) params.set('status', effStatus);
      if (effCategory) params.set('category', effCategory);
      if (q.trim()) params.set('q', q.trim());

      const res = await apiFetch(`/purchase-orders?${params.toString()}`);
      const list = res.items || [];
      setPos(list);
      const targetId = overrides?.selectId || selectedPo?.id;
      if (targetId) {
        const refreshed = list.find((p: any) => p.id === targetId);
        if (refreshed) {
          setSelectedPo(refreshed);
        } else if (!overrides?.selectId) {
          setSelectedPo(list[0] || null);
        }
      } else if (list.length > 0) {
        setSelectedPo(list[0]);
      }
    } catch (err: any) {
      setError(err.message);
    }
  };

  useEffect(() => {
    loadLookups();
  }, []);

  useEffect(() => {
    loadPos();
  }, [companyIdFilter, projectIdFilter, statusFilter, categoryFilter]);

  const openCreateForm = () => {
    setEditingId(null);
    setCompanyId(companyIdFilter || companies[0]?.id || '');
    setProjectId(projectIdFilter || '');
    setCategory(ExpenseCategory.MATERIALS);
    setOrderDate(today);
    setExpectedDeliveryDate('');
    setVendorId('');
    setVendorName('');
    setVendorContact('');
    setVendorAddress('');
    setDeliveryAddress('');
    setTaxRateId('');
    setNotes('');
    setItems([{ description: '', unit: 'nos', quantity: '1.000', unitPrice: '0.00' }]);
    setShowForm(true);
    setError(null);
  };

  const openEditForm = (po: any) => {
    setEditingId(po.id);
    setCompanyId(po.companyId || '');
    setProjectId(po.projectId || '');
    setCategory(po.category || ExpenseCategory.MATERIALS);
    setOrderDate(po.orderDate || today);
    setExpectedDeliveryDate(po.expectedDeliveryDate || '');
    setVendorId(po.vendorId || '');
    setVendorName(po.vendorName || '');
    setVendorContact(po.vendorContact || '');
    setVendorAddress(po.vendorAddress || '');
    setDeliveryAddress(po.deliveryAddress || '');
    setTaxRateId(po.taxRateId || '');
    setNotes(po.notes || '');
    setItems(
      (po.items || []).length > 0
        ? po.items.map((it: any) => ({
            description: it.description,
            unit: it.unit || '',
            quantity: String(it.quantity),
            unitPrice: String(it.unitPrice),
          }))
        : [{ description: '', unit: 'nos', quantity: '1.000', unitPrice: '0.00' }],
    );
    setShowForm(true);
    setError(null);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);
    setSaving(true);
    try {
      const validItems = items
        .filter((it) => it.description.trim())
        .map((it) => {
          const rawQty = String(it.quantity ?? '1').trim().replace(/,/g, '');
          const rawPrice = String(it.unitPrice ?? '0').trim().replace(/,/g, '');
          return {
            description: it.description.trim(),
            unit: it.unit.trim() || null,
            quantity: formatQuantity(rawQty || '1'),
            unitPrice: formatMoney(rawPrice || '0'),
          };
        });
      if (validItems.length === 0) {
        throw new Error('Add at least one line item with a description');
      }

      const payload = {
        companyId: companyId || null,
        projectId: projectId || null,
        category,
        orderDate,
        expectedDeliveryDate: expectedDeliveryDate || null,
        vendorId: vendorId || null,
        vendorName: vendorName.trim(),
        vendorContact: vendorContact.trim() || null,
        vendorAddress: vendorAddress.trim() || null,
        deliveryAddress: deliveryAddress.trim() || null,
        taxRateId: taxRateId || null,
        notes: notes.trim() || null,
        items: validItems,
      };

      const saved = editingId
        ? await apiFetch(`/purchase-orders/${editingId}`, {
            method: 'PUT',
            body: JSON.stringify(payload),
          })
        : await apiFetch('/purchase-orders', {
            method: 'POST',
            body: JSON.stringify(payload),
          });

      setShowForm(false);
      setSelectedPo(saved);
      setMessage(`Saved Purchase Order ${saved.number}`);

      // If current filters would hide the newly saved PO, clear the conflicting filter
      let nextComp = companyIdFilter;
      let nextProj = projectIdFilter;
      let nextStatus = statusFilter;
      let nextCat = categoryFilter;
      if (nextComp && saved.companyId !== nextComp) {
        nextComp = '';
        setCompanyIdFilter('');
      }
      if (nextProj && saved.projectId !== nextProj) {
        nextProj = '';
        setProjectIdFilter('');
      }
      if (nextStatus && saved.status !== nextStatus) {
        nextStatus = '';
        setStatusFilter('');
      }
      if (nextCat && saved.category !== nextCat) {
        nextCat = '';
        setCategoryFilter('');
      }
      await loadPos({
        companyId: nextComp,
        projectId: nextProj,
        status: nextStatus,
        category: nextCat,
        selectId: saved.id,
      });
    } catch (err: any) {
      const detailMsg = Array.isArray(err.details)
        ? err.details.map((d: any) => `${d.path || ''}: ${d.message}`).join('; ')
        : '';
      setError(detailMsg ? `${err.message} (${detailMsg})` : err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleAction = async (path: string, method: 'POST' | 'DELETE', successMsg: string) => {
    setError(null);
    setMessage(null);
    try {
      const res = await apiFetch(path, { method });
      if (method === 'DELETE') {
        setSelectedPo(null);
      } else if (res?.purchaseOrder) {
        setSelectedPo(res.purchaseOrder);
        setMessage(`${successMsg} (${res.expense?.number || ''})`);
      } else {
        setSelectedPo(res);
        setMessage(successMsg);
      }
      await loadPos();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleDownloadPdf = (po: any) => {
    apiDownload(`/purchase-orders/${po.id}/pdf`, `${po.number}.pdf`).catch((err) =>
      setError(err.message),
    );
  };

  const statusPillClass = (status: string) => {
    if (status === PurchaseOrderStatus.FULFILLED) return 'ok';
    if (status === PurchaseOrderStatus.ISSUED) return 'ok';
    if (status === PurchaseOrderStatus.CANCELLED) return 'bad';
    return 'warn';
  };

  return (
    <div>
      <div className="top">
        <h1>Purchase Orders</h1>
        <span className="sp" />
        <button className="btn pri" onClick={openCreateForm}>
          + New Purchase Order
        </button>
      </div>

      {error && <div className="error-banner">{error}</div>}
      {message && (
        <div
          className="card"
          style={{ background: '#e7f5ee', borderColor: '#b7e0c8', color: '#145a32' }}
        >
          {message}
        </div>
      )}

      <div className="card">
        <div className="top" style={{ gap: 8, flexWrap: 'wrap' }}>
          <input
            placeholder="Search PO number, vendor, project..."
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && loadPos()}
            style={{ maxWidth: 260 }}
          />
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            style={{ maxWidth: 160 }}
          >
            <option value="">All Statuses</option>
            <option value="DRAFT">DRAFT</option>
            <option value="PENDING_APPROVAL">PENDING APPROVAL</option>
            <option value="ISSUED">ISSUED</option>
            <option value="FULFILLED">FULFILLED</option>
            <option value="CANCELLED">CANCELLED</option>
          </select>
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            style={{ maxWidth: 190 }}
          >
            <option value="">All Categories</option>
            {Object.entries(CATEGORY_LABELS).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
          <button className="btn" onClick={() => loadPos()}>
            Search
          </button>
          {(companyIdFilter || projectIdFilter || statusFilter || categoryFilter || q) && (
            <button
              className="btn sm"
              onClick={() => {
                setCompanyIdFilter('');
                setProjectIdFilter('');
                setStatusFilter('');
                setCategoryFilter('');
                setQ('');
                activeProjectStore.setCompanyId('');
                activeProjectStore.setProjectId('');
                loadPos({ companyId: '', projectId: '', status: '', category: '' });
              }}
            >
              Show All POs
            </button>
          )}
        </div>
      </div>

      {showForm && (
        <div className="card">
          <h2>{editingId ? 'Edit Draft Purchase Order' : 'New Purchase Order'}</h2>
          <form onSubmit={handleSave}>
            <div className="grid g3">
              <div>
                <label>Company</label>
                <select value={companyId} onChange={(e) => setCompanyId(e.target.value)}>
                  <option value="">Default Company</option>
                  {companies.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.code ? `[${c.code}] ` : ''}
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label>Project (Optional)</label>
                <select
                  value={projectId}
                  onChange={(e) => {
                    const nextProjId = e.target.value;
                    setProjectId(nextProjId);
                    const foundProj = projects.find((p) => p.id === nextProjId);
                    if (foundProj?.companyId) {
                      setCompanyId(foundProj.companyId);
                    }
                  }}
                >
                  <option value="">Company Overhead (No Project)</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.code} · {p.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label>Category</label>
                <select value={category} onChange={(e) => setCategory(e.target.value)}>
                  {Object.entries(CATEGORY_LABELS).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label>Order Date</label>
                <input
                  type="date"
                  value={orderDate}
                  onChange={(e) => setOrderDate(e.target.value)}
                  required
                />
              </div>
              <div>
                <label>Expected Delivery Date</label>
                <input
                  type="date"
                  value={expectedDeliveryDate}
                  onChange={(e) => setExpectedDeliveryDate(e.target.value)}
                />
              </div>
              <div>
                <label>Tax Rate</label>
                <select value={taxRateId} onChange={(e) => setTaxRateId(e.target.value)}>
                  <option value="">No Tax (0%)</option>
                  {taxRates.map((tr) => (
                    <option key={tr.id} value={tr.id}>
                      {tr.name} ({tr.percent}%)
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid g2" style={{ marginTop: 10 }}>
              <div>
                <label>Select Registered Vendor / Subcon</label>
                <select
                  value={vendorId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setVendorId(id);
                    const found = vendors.find((v) => v.id === id);
                    if (found) {
                      setVendorName(found.name);
                      if (found.contactPerson || found.phone) {
                        setVendorContact(found.contactPerson || found.phone || '');
                      }
                      if (found.address) setVendorAddress(found.address);
                    }
                  }}
                >
                  <option value="">-- Custom / One-off Vendor --</option>
                  {vendors.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.code ? `[${v.code}] ` : ''}
                      {v.name} ({v.type})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label>Vendor / Supplier Name *</label>
                <input
                  value={vendorName}
                  onChange={(e) => setVendorName(e.target.value)}
                  placeholder="e.g. ABC Hardware Sdn Bhd"
                  required
                />
              </div>
              <div>
                <label>Vendor Contact / Attention</label>
                <input
                  value={vendorContact}
                  onChange={(e) => setVendorContact(e.target.value)}
                  placeholder="Contact person / phone"
                />
              </div>
              <div>
                <label>Vendor Address</label>
                <input
                  value={vendorAddress}
                  onChange={(e) => setVendorAddress(e.target.value)}
                  placeholder="Supplier billing address"
                />
              </div>
              <div>
                <label>Delivery / Site Address</label>
                <input
                  value={deliveryAddress}
                  onChange={(e) => setDeliveryAddress(e.target.value)}
                  placeholder="Site or store delivery address"
                />
              </div>
            </div>

            <h3 style={{ marginTop: 14 }}>Order Items</h3>
            {items.map((it, idx) => (
              <div
                key={idx}
                className="grid g4"
                style={{ gap: 8, marginBottom: 8, alignItems: 'end' }}
              >
                <div>
                  <label>Description *</label>
                  <input
                    value={it.description}
                    onChange={(e) => {
                      const next = [...items];
                      next[idx].description = e.target.value;
                      setItems(next);
                    }}
                    placeholder="Item description"
                    required
                  />
                </div>
                <div>
                  <label>Unit</label>
                  <input
                    value={it.unit}
                    onChange={(e) => {
                      const next = [...items];
                      next[idx].unit = e.target.value;
                      setItems(next);
                    }}
                    placeholder="nos / m3 / bag"
                  />
                </div>
                <div>
                  <label>Qty</label>
                  <input
                    value={it.quantity}
                    onChange={(e) => {
                      const next = [...items];
                      next[idx].quantity = e.target.value;
                      setItems(next);
                    }}
                    required
                  />
                </div>
                <div style={{ display: 'flex', gap: 6, alignItems: 'end' }}>
                  <div style={{ flex: 1 }}>
                    <label>Unit Price (RM)</label>
                    <input
                      value={it.unitPrice}
                      onChange={(e) => {
                        const next = [...items];
                        next[idx].unitPrice = e.target.value;
                        setItems(next);
                      }}
                      required
                    />
                  </div>
                  {items.length > 1 && (
                    <button
                      type="button"
                      className="btn sm"
                      onClick={() => setItems(items.filter((_, i) => i !== idx))}
                    >
                      Remove
                    </button>
                  )}
                </div>
              </div>
            ))}
            <button
              type="button"
              className="btn sm"
              onClick={() =>
                setItems([
                  ...items,
                  { description: '', unit: 'nos', quantity: '1.000', unitPrice: '0.00' },
                ])
              }
            >
              + Add Item
            </button>

            <div style={{ marginTop: 10 }}>
              <label>Notes / Payment Terms</label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="e.g. 30 days credit term, deliver before 5pm"
              />
            </div>

            <div className="top" style={{ marginTop: 12, gap: 8 }}>
              <button type="submit" className="btn pri" disabled={saving}>
                {saving ? 'Saving...' : 'Save Purchase Order'}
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
          <h2>Purchase Orders ({pos.length})</h2>
          {pos.map((po) => (
            <div
              key={po.id}
              onClick={() => setSelectedPo(po)}
              style={{
                padding: '10px',
                borderBottom: '1px solid var(--line)',
                cursor: 'pointer',
                background: selectedPo?.id === po.id ? 'var(--brand-soft)' : 'transparent',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <b>{po.number}</b>
                <span className={`pill ${statusPillClass(po.status)}`}>{po.status}</span>
              </div>
              <div className="small" style={{ marginTop: 2 }}>
                {po.vendorName}
              </div>
              <div className="small muted">
                {po.orderDate} &middot; {po.project ? po.project.code : 'Overhead'} &middot; RM{' '}
                {po.total}
              </div>
            </div>
          ))}
          {pos.length === 0 && <p className="muted">No purchase orders found.</p>}
        </div>

        <div className="card">
          {!selectedPo ? (
            <p className="muted">Select a purchase order to view details.</p>
          ) : (
            <>
              <div className="top" style={{ marginBottom: 8, flexWrap: 'wrap', gap: 6 }}>
                <div>
                  <h2 style={{ margin: 0 }}>
                    {selectedPo.number} &middot; {selectedPo.vendorName}
                  </h2>
                  <div className="small muted">
                    Company: {selectedPo.company?.name || '-'} &middot; Project:{' '}
                    {selectedPo.project
                      ? `${selectedPo.project.code} ${selectedPo.project.name}`
                      : 'Overhead'}{' '}
                    &middot; Order Date: {selectedPo.orderDate} &middot; Created by:{' '}
                    {selectedPo.createdBy?.name || '-'}
                  </div>
                </div>
                <span className="sp" />
                <button className="btn sm" onClick={() => handleDownloadPdf(selectedPo)}>
                  Download PDF
                </button>
                {selectedPo.status === PurchaseOrderStatus.DRAFT && (
                  <>
                    <button className="btn sm" onClick={() => openEditForm(selectedPo)}>
                      Edit
                    </button>
                    <button
                      className="btn pri sm"
                      onClick={() =>
                        handleAction(
                          `/purchase-orders/${selectedPo.id}/issue`,
                          'POST',
                          `Issued ${selectedPo.number}`,
                        )
                      }
                    >
                      Issue PO
                    </button>
                    <button
                      className="btn sm"
                      onClick={() =>
                        handleAction(
                          `/purchase-orders/${selectedPo.id}`,
                          'DELETE',
                          `Deleted ${selectedPo.number}`,
                        )
                      }
                    >
                      Delete
                    </button>
                  </>
                )}
                {selectedPo.status === PurchaseOrderStatus.PENDING_APPROVAL && isOwnerOrOffice && (
                  <>
                    <button
                      className="btn pri sm"
                      onClick={() =>
                        handleAction(
                          `/purchase-orders/${selectedPo.id}/approve`,
                          'POST',
                          `Approved & Issued ${selectedPo.number}`,
                        )
                      }
                    >
                      Approve &amp; Issue
                    </button>
                    <button
                      className="btn sm"
                      onClick={async () => {
                        const reason = window.prompt('Rejection reason:');
                        if (!reason) return;
                        try {
                          const updated = await apiFetch(`/purchase-orders/${selectedPo.id}/reject`, {
                            method: 'POST',
                            body: JSON.stringify({ reason }),
                          });
                          setSelectedPo(updated);
                          setMessage(`Returned ${selectedPo.number} to DRAFT`);
                          await loadPos();
                        } catch (err: any) {
                          setError(err.message);
                        }
                      }}
                    >
                      Reject
                    </button>
                  </>
                )}
                {selectedPo.status === PurchaseOrderStatus.ISSUED && !selectedPo.expenseId && (
                  <button
                    className="btn sm"
                    onClick={() =>
                      handleAction(
                        `/purchase-orders/${selectedPo.id}/revert-to-draft`,
                        'POST',
                        `Reverted ${selectedPo.number} to DRAFT for editing`,
                      )
                    }
                  >
                    Revert to Draft
                  </button>
                )}
                {selectedPo.status === PurchaseOrderStatus.ISSUED && isOwnerOrOffice && (
                  <button
                    className="btn pri sm"
                    onClick={() =>
                      handleAction(
                        `/purchase-orders/${selectedPo.id}/convert-to-expense`,
                        'POST',
                        `Converted ${selectedPo.number} to Expense`,
                      )
                    }
                  >
                    Convert to Expense
                  </button>
                )}
                {(selectedPo.status === PurchaseOrderStatus.DRAFT ||
                  selectedPo.status === PurchaseOrderStatus.ISSUED) && (
                  <button
                    className="btn sm"
                    onClick={() =>
                      handleAction(
                        `/purchase-orders/${selectedPo.id}/cancel`,
                        'POST',
                        `Cancelled ${selectedPo.number}`,
                      )
                    }
                  >
                    Cancel PO
                  </button>
                )}
              </div>

              {selectedPo.expense && (
                <div
                  className="card"
                  style={{ background: '#eef5ff', borderColor: '#bdd4ff', padding: 10, marginBottom: 10 }}
                >
                  Converted to Expense: <b>{selectedPo.expense.number}</b> ({selectedPo.expense.status})
                </div>
              )}

              <div className="grid g2 small" style={{ marginBottom: 12 }}>
                <div>
                  <b>Vendor Contact:</b> {selectedPo.vendorContact || '-'}
                  <br />
                  <b>Vendor Address:</b> {selectedPo.vendorAddress || '-'}
                </div>
                <div>
                  <b>Expected Delivery:</b> {selectedPo.expectedDeliveryDate || '-'}
                  <br />
                  <b>Delivery Address:</b> {selectedPo.deliveryAddress || '-'}
                </div>
              </div>

              <table>
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Description</th>
                    <th>Unit</th>
                    <th className="num">Qty</th>
                    <th className="num">Unit Price (RM)</th>
                    <th className="num">Amount (RM)</th>
                  </tr>
                </thead>
                <tbody>
                  {(selectedPo.items || []).map((it: any, idx: number) => (
                    <tr key={it.id || idx}>
                      <td>{idx + 1}</td>
                      <td>{it.description}</td>
                      <td>{it.unit || '-'}</td>
                      <td className="num">{it.quantity}</td>
                      <td className="num">{it.unitPrice}</td>
                      <td className="num bold">{it.amount}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div style={{ textAlign: 'right', marginTop: 12 }}>
                <div>Subtotal: RM {selectedPo.subtotal}</div>
                <div>
                  Tax ({selectedPo.taxPercent}%): RM {selectedPo.taxAmount}
                </div>
                <div style={{ fontSize: 16, fontWeight: 700, marginTop: 4 }}>
                  Total: RM {selectedPo.total}
                </div>
              </div>

              {selectedPo.notes && (
                <p className="small muted" style={{ marginTop: 10 }}>
                  <b>Notes:</b> {selectedPo.notes}
                </p>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
