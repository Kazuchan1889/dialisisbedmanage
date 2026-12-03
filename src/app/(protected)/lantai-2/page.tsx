'use client';

import { useEffect, useState, useCallback } from 'react';
import BedUnit, { isMachineDamagedOrRepaired } from '@/components/BedUnit';
import { getBedCategory } from '@/lib/bedUtils';
import BedModal from '@/components/BedModal';

interface Bed {
  id: string;
  bedCode: string;
  floor: number;
  section: string;
  position: number;
  status: 'AVAILABLE' | 'OCCUPIED' | 'MAINTENANCE';
  patientName?: string | null;
  patientId?: string | null;
  notes?: string | null;
  machine?: {
    id: string;
    machineCode: string;
    status: 'AVAILABLE' | 'IN_USE' | 'MAINTENANCE';
    notes?: string | null;
  } | null;
}

export default function Lantai2Page() {
  const [beds, setBeds] = useState<Bed[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedBed, setSelectedBed] = useState<Bed | null>(null);

  const fetchBeds = useCallback(async () => {
    try {
      const res = await fetch('/api/beds?floor=2');
      const data = await res.json();
      setBeds(data);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchBeds(); }, [fetchBeds]);

  const getBed = (code: string) => beds.find((b) => b.bedCode === code);

  const handleSave = (updated: Bed) => {
    setBeds((prev) => prev.map((b) => (b.id === updated.id ? updated : b)));
  };

  const clearAllBeds = async () => {
    if (!confirm('AWAS! Anda yakin ingin mengosongkan SEMUA bed di Lantai 2 khusus pada HARI INI? Jadwal esok hari tidak akan terhapus.')) return;
    const pwd = prompt('Ketik "KOSONG" untuk melanjutkan:');
    if (pwd !== 'KOSONG') return;
    
    try {
      const d = new Date();
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      const todayStr = `${y}-${m}-${day}`;

      const res = await fetch('/api/beds/clear', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ floor: 2, date: todayStr })
      });
      if (!res.ok) throw new Error('Gagal mengosongkan bed');
      alert('Semua bed di Lantai 2 pada hari ini berhasil dikosongkan.');
      fetchBeds();
    } catch (e: any) {
      alert(e.message);
    }
  };

  const stats = {
    available: beds.filter((b) => b.status === 'AVAILABLE' && !isMachineDamagedOrRepaired(b.machine)).length,
    occupied: beds.filter((b) => b.status === 'OCCUPIED' && !isMachineDamagedOrRepaired(b.machine)).length,
    maintenance: beds.filter((b) => b.status === 'MAINTENANCE' || isMachineDamagedOrRepaired(b.machine)).length,
    rusak: beds.filter((b) => b.machine && b.machine.status === 'MAINTENANCE').length,
    repair: beds.filter((b) => b.status === 'MAINTENANCE' || (b.machine && b.machine.status === 'AVAILABLE' && b.machine.notes && b.machine.notes.startsWith('[REPAIRED]'))).length,
    quota: beds.filter((b) => getBedCategory(b.bedCode, 2) === 'QUOTA').length,
    mandiri: beds.filter((b) => getBedCategory(b.bedCode, 2) === 'MANDIRI').length,
  };

  if (loading) {
    return (
      <>
        <div className="topbar">
          <div className="topbar-title">Lantai 2 — Peta Ruangan</div>
        </div>
        <div className="page-container" style={{ textAlign: 'center', paddingTop: 60 }}>
          <div className="spinner spinner-dark" style={{ margin: '0 auto 12px' }} />
          <p style={{ color: '#64748b', fontSize: 13 }}>Memuat data tempat tidur...</p>
        </div>
      </>
    );
  }

  // Helper to render a bed cell or fallback bed unit
  const B = (code: string, showCode = true) => {
    const bed = getBed(code);
    if (!bed) {
      return (
        <div
          className="bed-unit bed-available"
          style={{ cursor: 'pointer' }}
          onClick={() => setSelectedBed({
            id: `temp-${code}`,
            bedCode: code,
            floor: 2,
            section: '',
            position: 0,
            status: 'AVAILABLE'
          })}
        >
          <div className="bed-rect">
            {showCode && <span>{code}</span>}
          </div>
          <div className="machine-sq" />
        </div>
      );
    }
    return <BedUnit bed={bed} onClick={setSelectedBed} showCode={showCode} />;
  };

  return (
    <>
      <div className="topbar">
        <div>
          <div className="topbar-title">Lantai 2 — Peta Ruangan</div>
          <div className="topbar-date">Klinik Utama Jakarta Kidney Center</div>
        </div>
        <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
          <button 
            onClick={clearAllBeds} 
            style={{ padding: '8px 16px', background: '#fee2e2', border: '1px solid #f87171', color: '#ef4444', borderRadius: 8, fontSize: 13, fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6, transition: 'all 0.15s' }}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3 6h18M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2"/></svg>
            Kosongkan Semua Bed
          </button>
          <div className="floor-legend">
            <div className="legend-item">
              <div className="legend-dot" style={{ background: '#d1fae5', border: '1.5px solid #6ee7b7' }} />
              Tersedia ({stats.available})
            </div>
            <div className="legend-item">
              <div className="legend-dot" style={{ background: '#fee2e2', border: '1.5px solid #fca5a5' }} />
              Terisi ({stats.occupied})
            </div>
            <div className="legend-item">
              <div className="legend-dot" style={{ background: '#ffedd5', border: '1.5px solid #ea580c' }} />
              Mesin Rusak ({stats.rusak})
            </div>
            <div className="legend-item">
              <div className="legend-dot" style={{ background: '#fef3c7', border: '1.5px solid #fcd34d' }} />
              Perawatan / Repair ({stats.repair})
            </div>
          </div>
        </div>
      </div>

      <div className="page-container">
        <div className="page-header">
          <h1 className="page-title">Lantai 2</h1>
          <p className="page-subtitle">DYALISIS BED AND MACHINE MANAGEMENT — Klinik Utama Jakarta Kidney Center Lantai 2</p>
        </div>

        {/* Mobile Legend */}
        <div className="mobile-legend">
          <div className="legend-item"><div className="legend-dot" style={{ background: '#d1fae5', border: '1.5px solid #6ee7b7' }} />Tersedia ({stats.available})</div>
          <div className="legend-item"><div className="legend-dot" style={{ background: '#fee2e2', border: '1.5px solid #fca5a5' }} />Terisi ({stats.occupied})</div>
          <div className="legend-item"><div className="legend-dot" style={{ background: '#ffedd5', border: '1.5px solid #ea580c' }} />Mesin Rusak ({stats.rusak})</div>
          <div className="legend-item"><div className="legend-dot" style={{ background: '#fef3c7', border: '1.5px solid #fcd34d' }} />Perawatan / Repair ({stats.repair})</div>
        </div>

        {/* Summary Stats */}
        <div style={{ display: 'flex', gap: 12, marginBottom: 20, flexWrap: 'wrap' }}>
          <div className="stat-card" style={{ padding: '14px 20px', minWidth: 160 }}>
            <div className="stat-card-icon" style={{ background: 'linear-gradient(135deg, #1e6fa6, #2d8fd6)', width: 38, height: 38 }}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2">
                <path d="M2 10h20v10H2zM2 10V6a2 2 0 012-2h16a2 2 0 012 2v4" />
              </svg>
            </div>
            <div>
              <div className="stat-card-value" style={{ fontSize: 22 }}>{beds.length}</div>
              <div className="stat-card-label">Total Bed</div>
              <div style={{ fontSize: 11, color: '#64748b', marginTop: 2 }}>
                Quota {stats.quota} · Mandiri {stats.mandiri}
              </div>
            </div>
          </div>
          <div className="stat-card" style={{ padding: '14px 20px', minWidth: 160 }}>
            <div className="stat-card-icon" style={{ background: 'linear-gradient(135deg, #10b981, #34d399)', width: 38, height: 38 }}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2">
                <path d="M22 11.08V12a10 10 0 11-5.93-9.14M22 4L12 14.01l-3-3" />
              </svg>
            </div>
            <div>
              <div className="stat-card-value" style={{ fontSize: 22, color: '#10b981' }}>{stats.available}</div>
              <div className="stat-card-label">Tersedia</div>
            </div>
          </div>
          <div className="stat-card" style={{ padding: '14px 20px', minWidth: 160 }}>
            <div className="stat-card-icon" style={{ background: 'linear-gradient(135deg, #ef4444, #f87171)', width: 38, height: 38 }}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2">
                <path d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2M12 11a4 4 0 100-8 4 4 0 000 8z" />
              </svg>
            </div>
            <div>
              <div className="stat-card-value" style={{ fontSize: 22, color: '#ef4444' }}>{stats.occupied}</div>
              <div className="stat-card-label">Terisi</div>
            </div>
          </div>
          <div className="stat-card" style={{ padding: '14px 20px', minWidth: 160 }}>
            <div className="stat-card-icon" style={{ background: 'linear-gradient(135deg, #f59e0b, #fbbf24)', width: 38, height: 38 }}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2">
                <path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4" />
              </svg>
            </div>
            <div>
              <div className="stat-card-value" style={{ fontSize: 22, color: '#f59e0b' }}>{stats.maintenance}</div>
              <div className="stat-card-label">Perawatan</div>
            </div>
          </div>
        </div>

        <div className="floor-map-container">
          <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: '0.05em', textTransform: 'uppercase', marginBottom: 2 }}>
            DYALISIS BED AND MACHINE MANAGEMENT
          </div>
          <div style={{ fontSize: 10, fontWeight: 600, color: '#475569', marginBottom: 20 }}>
            KLINIK UTAMA JAKARTA KIDNEY CENTER Lantai 2
          </div>

          <div style={{ minWidth: 850 }}>

            {/* ===== ROW 1: TOP ===== */}
            <div style={{ display: 'flex', gap: 16, marginBottom: 16, alignItems: 'stretch' }}>

              {/* KALIKS ROOM (4 Bed): T24, A25 / T23, T26 */}
              <div className="bed-section" style={{ width: 190, padding: 12 }}>
                <div className="bed-section-label">KALIKS ROOM (4 Bed)</div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px 10px' }}>
                  {B('T24')}{B('A25')}
                  {B('T23')}{B('T26')}
                </div>
              </div>

              {/* Center — Nurse Station */}
              <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: 12, padding: 16 }}>
                <div className="nurse-station" style={{ width: '100%', maxWidth: 200, height: 70 }}>
                  <span style={{ fontSize: 13, fontWeight: 700 }}>Nurse Room</span>
                </div>
              </div>

              {/* Right — Doctor Consultation Room */}
              <div className="bed-section" style={{ width: 190, padding: 12, display: 'flex' }}>
                <div className="doctor-room" style={{ flex: 1, height: '100%', minHeight: 90, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <div style={{ textAlign: 'center', fontWeight: 600 }}>
                    <div>Doctor</div>
                    <div>Consultation</div>
                    <div>Room</div>
                  </div>
                </div>
              </div>

            </div>

            {/* ===== ROW 2: BOTTOM ===== */}
            <div style={{ display: 'flex', gap: 16, alignItems: 'stretch' }}>

              {/* KORTEKS ROOM (7 Bed): A22 solo, lalu A21/T16, A20/T17, T19/T18 */}
              <div className="bed-section" style={{ width: 190, padding: 12 }}>
                <div className="bed-section-label">KORTEKS ROOM (7 Bed)</div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px 10px' }}>
                  {B('A22')}<div style={{ width: 72, height: 22 }} />
                  {B('A21')}{B('T16')}
                  {B('A20')}{B('T17')}
                  {B('T19')}{B('T18')}
                </div>
              </div>

              {/* MEDULA ROOM (12 Bed) */}
              <div
                className="bed-section"
                style={{
                  flex: 1,
                  padding: 12,
                  position: 'relative',
                  minHeight: 430,
                  background: '#f8fafc',
                  border: '2px solid #3b82f6',
                  borderRadius: 8,
                  overflow: 'hidden',
                }}
              >
                <div
                  className="bed-section-label"
                  style={{
                    marginBottom: 10,
                  }}
                >
                  MEDULA ROOM (12 Bed)
                </div>

                {/* LEFT SIDE */}
                <div
                  style={{
                    position: 'absolute',
                    left: 12,
                    top: 38,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 14,
                  }}
                >
                  {B('T15')}
                  {B('T14')}
                  {B('T13')}

                  {/* divider space */}
                  <div
                    style={{
                      width: 90,
                      height: 8,
                      background: '#ffffff',
                      borderRadius: 999,
                      opacity: 0.9,
                    }}
                  />

                  {B('T12')}
                  {B('T11')}
                  {B('T10')}
                </div>

                {/* RIGHT SIDE */}
                <div
                  style={{
                    position: 'absolute',
                    right: 12,
                    top: 14,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 14,
                  }}
                >
                  {B('T4')}
                  {B('T5')}
                  {B('T6')}
                  {B('T7')}
                  {B('T8')}
                  {B('T9')}
                </div>

                {/* CENTER OBJECTS / WALKWAY */}
                <div
                  style={{
                    position: 'absolute',
                    left: '50%',
                    top: '50%',
                    transform: 'translate(-50%, -50%)',
                    width: '48%',
                    height: '78%',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    opacity: 0.22,
                  }}
                >

                  {/* TOP BLOCKS */}
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'flex-start',
                    }}
                  >
                    <div
                      style={{
                        width: 110,
                        height: 80,
                        background: '#ffffff',
                        borderRadius: 4,
                      }}
                    />

                    <div
                      style={{
                        width: 55,
                        height: 86,
                        background: '#ffffff',
                        borderRadius: 4,
                      }}
                    />
                  </div>

                  {/* BOTTOM BLOCKS */}
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'flex-end',
                    }}
                  >
                    <div
                      style={{
                        width: 85,
                        height: 78,
                        background: '#ffffff',
                        borderRadius: 4,
                      }}
                    />

                    <div
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 10,
                      }}
                    >
                      <div
                        style={{
                          width: 90,
                          height: 34,
                          background: '#ffffff',
                          borderRadius: 4,
                        }}
                      />

                      <div
                        style={{
                          width: 90,
                          height: 34,
                          background: '#ffffff',
                          borderRadius: 4,
                        }}
                      />
                    </div>

                    <div
                      style={{
                        width: 22,
                        height: 30,
                        background: '#ffffff',
                        borderRadius: 4,
                      }}
                    />
                  </div>
                </div>
              </div>

              {/* PAPILA ROOM (7 Bed): [empty,T1], [T3,T2], [TU4,TU1], [TU3,TU2] */}
              <div className="bed-section" style={{ width: 190, padding: 12 }}>
                <div className="bed-section-label">PAPILA ROOM (7 Bed)</div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px 10px' }}>
                  <div style={{ width: 72, height: 22 }} />{B('T1')}
                  {B('T3')}{B('T2')}
                  {B('TU4')}{B('TU1')}
                  {B('TU3')}{B('TU2')}
                </div>
              </div>

            </div>

          </div>
        </div>

      </div>

      {/* Bed Modal */}
      {selectedBed && (
        <BedModal
          bed={selectedBed}
          onClose={() => setSelectedBed(null)}
          onSave={handleSave}
        />
      )}
    </>
  );
}
