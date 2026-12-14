import React, { useEffect, useState } from 'react';
import { Role, VendorType } from '@construction/shared';
import { apiFetch } from '../lib/api';
import { authStore } from '../lib/auth';

export const VendorsPage: React.FC = () => {
  const { user } = authStore.getState();
  const canEdit = user?.role === Role.OWNER || user?.role === Role.OFFICE;

  const [vendors, setVendors] = useState<any[]>([]);
  const [q, setQ] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [showInactive, setShowInactive] = useState(false);

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [type, setType] = useState<string>(VendorType.SUPPLIER);
  const [registrationNo, setRegistrationNo] = useState('');
  const [tin, setTin] = useState('');
  const [sstNo, setSstNo] = useState('');
  const [contactPerson, setContactPerson] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [bankDetails, setBankDetails] = useState('');
  const [defaultPaymentTermDays, setDefaultPaymentTermDays] = useState('30');

  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const loadVendors = async () => {
    try {
      const params = new URLSearchParams({ pageSize: '100' });
      if (q.trim()) params.set('q', q.trim());
      if (typeFilter) params.set('type', typeFilter);
      if (!showInactive) params.set('isActive', 'true');
      const res = await apiFetch(`/vendors?${params.toString()}`);
      setVendors(res.items || []);
    } catch (err: any) {
      setError(err.message);
    }
  };

  useEffect(() => {
    loadVendors();
  }, [typeFilter, showInactive]);

  const openCreate = () => {
    setEditingId(null);
    setCode('');
    setName('');
    setType(VendorType.SUPPLIER);
    setRegistrationNo('');
    setTin('');
    setSstNo('');
    setContactPerson('');
    setPhone('');
    setEmail('');
    setAddress('');
    setBankDetails('');
    setDefaultPaymentTermDays('30');
    setShowForm(true);
    setError(null);
  };

  const openEdit = (v: any) => {
    setEditingId(v.id);
    setCode(v.code || '');
    setName(v.name || '');
    setType(v.type || VendorType.SUPPLIER);
    setRegistrationNo(v.registrationNo || '');
    setTin(v.tin || '');
    setSstNo(v.sstNo || '');
    setContactPerson(v.contactPerson || '');
    setPhone(v.phone || '');
    setEmail(v.email || '');
    setAddress(v.address || '');
    setBankDetails(v.bankDetails || '');
    setDefaultPaymentTermDays(String(v.defaultPaymentTermDays ?? 30));
    setShowForm(true);
    setError(null);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const payload = {
        code: code.trim() || null,
        name: name.trim(),
        type,
        registrationNo: registrationNo.trim() || null,
        tin: tin.trim() || null,
        sstNo: sstNo.trim() || null,
        contactPerson: contactPerson.trim() || null,
        phone: phone.trim() || null,
        email: email.trim() || null,
        address: address.trim() || null,
        bankDetails: bankDetails.trim() || null,
        defaultPaymentTermDays: Number(defaultPaymentTermDays) || 30,
      };
      if (editingId) {
        await apiFetch(`/vendors/${editingId}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
      } else {
        await apiFetch('/vendors', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      setShowForm(false);
      await loadVendors();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleDeactivate = async (id: string) => {
    try {
      await apiFetch(`/vendors/${id}`, { method: 'DELETE' });
      await loadVendors();
    } catch (err: any) {
      setError(err.message);
    }
  };

  return (
    <div>
      <div className="top">
        <h1>Vendors &amp; Subcontractors</h1>
        <span className="sp" />
        {canEdit && (
          <button className="btn pri" onClick={openCreate}>
            + New Vendor / Subcon
          </button>
        )}
      </div>

      {error && <div className="err">{error}</div>}

      <div className="card">
        <div className="top" style={{ gap: 8, flexWrap: 'wrap' }}>
          <input
            placeholder="Search code, name, contact, phone..."
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && loadVendors()}
            style={{ maxWidth: 260 }}
          />
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            style={{ maxWidth: 180 }}
          >
            <option value="">All Types</option>
            <option value="SUPPLIER">Supplier</option>
            <option value="SUBCONTRACTOR">Subcontractor</option>
          </select>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, margin: 0 }}>
            <input
              type="checkbox"
              checked={showInactive}
              onChange={(e) => setShowInactive(e.target.checked)}
              style={{ width: 'auto' }}
            />
            Show inactive
          </label>
          <button className="btn" onClick={loadVendors}>
            Search
          </button>
        </div>
      </div>

      {showForm && (
        <div className="card">
          <h2>{editingId ? 'Edit Vendor / Subcontractor' : 'New Vendor / Subcontractor'}</h2>
          <form onSubmit={handleSave}>
            <div className="grid g3">
              <div>
                <label>Short Code</label>
                <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="e.g. HW01" />
              </div>
              <div>
                <label>Company / Vendor Name *</label>
                <input value={name} onChange={(e) => setName(e.target.value)} required />
              </div>
              <div>
                <label>Type</label>
                <select value={type} onChange={(e) => setType(e.target.value)}>
                  <option value="SUPPLIER">Supplier</option>
                  <option value="SUBCONTRACTOR">Subcontractor</option>
                </select>
              </div>
              <div>
                <label>Registration No (SSM)</label>
                <input value={registrationNo} onChange={(e) => setRegistrationNo(e.target.value)} />
              </div>
              <div>
                <label>TIN</label>
                <input value={tin} onChange={(e) => setTin(e.target.value)} />
              </div>
              <div>
                <label>SST No</label>
                <input value={sstNo} onChange={(e) => setSstNo(e.target.value)} />
              </div>
              <div>
                <label>Contact Person</label>
                <input value={contactPerson} onChange={(e) => setContactPerson(e.target.value)} />
              </div>
              <div>
                <label>Phone</label>
                <input value={phone} onChange={(e) => setPhone(e.target.value)} />
              </div>
              <div>
                <label>Email</label>
                <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
              </div>
            </div>
            <div className="grid g3" style={{ marginTop: 10 }}>
              <div>
                <label>Address</label>
                <input value={address} onChange={(e) => setAddress(e.target.value)} />
              </div>
              <div>
                <label>Bank Details</label>
                <input value={bankDetails} onChange={(e) => setBankDetails(e.target.value)} />
              </div>
              <div>
                <label>Payment Terms (Days)</label>
                <input
                  type="number"
                  min={0}
                  value={defaultPaymentTermDays}
                  onChange={(e) => setDefaultPaymentTermDays(e.target.value)}
                />
              </div>
            </div>
            <div className="top" style={{ marginTop: 12, gap: 8 }}>
              <button type="submit" className="btn pri" disabled={saving}>
                {saving ? 'Saving...' : 'Save'}
              </button>
              <button type="button" className="btn" onClick={() => setShowForm(false)}>
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}

      <div className="card">
        <table>
          <thead>
            <tr>
              <th>Code</th>
              <th>Name</th>
              <th>Type</th>
              <th>Contact</th>
              <th className="num">Total POs (RM)</th>
              <th className="num">Total Expenses (RM)</th>
              <th>Status</th>
              {canEdit && <th>Actions</th>}
            </tr>
          </thead>
          <tbody>
            {vendors.map((v) => (
              <tr key={v.id}>
                <td className="bold">{v.code || '-'}</td>
                <td className="bold">{v.name}</td>
                <td>
                  <span className="pill">{v.type}</span>
                </td>
                <td className="small">
                  {v.contactPerson || '-'} {v.phone ? `· ${v.phone}` : ''}
                </td>
                <td className="num">{v.totalPoAmount || '0.00'}</td>
                <td className="num bold">{v.totalExpenseAmount || '0.00'}</td>
                <td>
                  <span className={`pill ${v.isActive ? 'ok' : 'bad'}`}>
                    {v.isActive ? 'ACTIVE' : 'INACTIVE'}
                  </span>
                </td>
                {canEdit && (
                  <td>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button className="btn sm" onClick={() => openEdit(v)}>
                        Edit
                      </button>
                      {v.isActive && (
                        <button className="btn sm" onClick={() => handleDeactivate(v.id)}>
                          Deactivate
                        </button>
                      )}
                    </div>
                  </td>
                )}
              </tr>
            ))}
            {vendors.length === 0 && (
              <tr>
                <td colSpan={canEdit ? 8 : 7} className="muted">
                  No vendors or subcontractors recorded yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
