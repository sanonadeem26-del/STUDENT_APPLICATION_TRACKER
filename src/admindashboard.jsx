import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from './lib/supabaseClient.js';
import './admin.css';
import uetLogo from './assets/logo.png';

function formatDate(value) {
    if (!value) return '—';
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? '—' : date.toLocaleDateString('en-GB', {
        day: '2-digit', month: 'short', year: 'numeric',
    });
}

function dateInputValue(value) {
    if (!value) return '';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

function AdminDashboard() {
    const navigate = useNavigate();
    const [applications, setApplications] = useState([]);
    const [filters, setFilters] = useState({ search: '', status: '', type: '', urgency: '', teacher: '', fromDate: '', toDate: '' });
    const [teachers, setTeachers] = useState([]);
    const [assignmentValues, setAssignmentValues] = useState({});
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState('');
    const [actionError, setActionError] = useState('');
    const [notice, setNotice] = useState('');
    const [assigningId, setAssigningId] = useState(null);
    const [teacherForm, setTeacherForm] = useState({
        full_name: '',
        teacher_number: '',
        department: '',
        email: '',
        temporary_password: '',
    });
    const [creatingTeacher, setCreatingTeacher] = useState(false);
    const [teacherFormError, setTeacherFormError] = useState('');
    const [teacherFormNotice, setTeacherFormNotice] = useState('');

    const fetchDashboard = useCallback(async () => {
        const [applicationsResult, teachersResult] = await Promise.all([
            supabase
                .from('applications')
                .select('id, student_id, teacher_id, application_type, subject, description, urgency, status, created_at, updated_at, students(full_name, student_number, department, semester), teachers(full_name, teacher_number)')
                .order('created_at', { ascending: false }),
            supabase
                .from('teachers')
                .select('id, teacher_number, full_name, department')
                .order('full_name', { ascending: true }),
        ]);

        if (applicationsResult.error) throw applicationsResult.error;
        if (teachersResult.error) throw teachersResult.error;
        const rows = applicationsResult.data ?? [];
        return {
            applications: rows,
            teachers: teachersResult.data ?? [],
            assignmentValues: Object.fromEntries(rows.map(application => [application.id, application.teacher_id ?? ''])),
        };
    }, []);

    const loadDashboard = useCallback(async () => {
        setLoading(true);
        setLoadError('');
        try {
            const result = await fetchDashboard();
            setApplications(result.applications);
            setTeachers(result.teachers);
            setAssignmentValues(result.assignmentValues);
            return true;
        } catch (error) {
            setLoadError(error.message || 'Could not load admin data.');
            return false;
        } finally {
            setLoading(false);
        }
    }, [fetchDashboard]);

    useEffect(() => {
        let active = true;
        fetchDashboard().then(result => {
            if (!active) return;
            setApplications(result.applications);
            setTeachers(result.teachers);
            setAssignmentValues(result.assignmentValues);
        }).catch(error => {
            if (active) setLoadError(error.message || 'Could not load admin data.');
        }).finally(() => {
            if (active) setLoading(false);
        });
        return () => { active = false; };
    }, [fetchDashboard]);

    async function handleAssignment(application) {
        const teacherId = assignmentValues[application.id];
        if (!teacherId || teacherId === application.teacher_id) return;

        setAssigningId(application.id);
        setActionError('');
        setNotice('');

        try {
            // This update intentionally sends only teacher_id. Status and all
            // other application fields remain controlled by database policy.
            const { data, error } = await supabase
                .from('applications')
                .update({ teacher_id: teacherId })
                .eq('id', application.id)
                .select('id')
                .maybeSingle();

            if (error) throw error;
            if (!data) throw new Error('The assignment was not saved. Refresh the application list and try again.');
            setNotice('Teacher assignment saved.');
            await loadDashboard();
        } catch (error) {
            setActionError(error.message || 'Could not save this teacher assignment.');
        } finally {
            setAssigningId(null);
        }
    }

    function updateTeacherForm(event) {
        const { name, value } = event.target;
        setTeacherForm(current => ({ ...current, [name]: value }));
    }

    async function handleCreateTeacher(event) {
        event.preventDefault();
        setCreatingTeacher(true);
        setTeacherFormError('');
        setTeacherFormNotice('');

        try {
            const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
            if (sessionError) throw sessionError;
            if (!sessionData.session?.access_token) {
                await supabase.auth.signOut({ scope: 'local' });
                navigate('/admin', { replace: true });
                return;
            }

            const response = await fetch('http://localhost:5000/api/admin/teachers', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${sessionData.session.access_token}`,
                },
                body: JSON.stringify({
                    full_name: teacherForm.full_name.trim(),
                    teacher_number: teacherForm.teacher_number.trim(),
                    department: teacherForm.department.trim(),
                    email: teacherForm.email.trim(),
                    temporary_password: teacherForm.temporary_password,
                }),
            });

            const result = await response.json().catch(() => ({}));
            if (!response.ok) throw new Error(result.error || 'The backend could not create this teacher account.');

            setTeacherForm({ full_name: '', teacher_number: '', department: '', email: '', temporary_password: '' });
            const refreshed = await loadDashboard();
            setTeacherFormNotice(refreshed
                ? 'Teacher account created and added to the teacher list. Share the temporary password with the teacher securely.'
                : 'Teacher account was created, but the teacher list could not refresh. Use Refresh to try again.');
        } catch (error) {
            setTeacherFormError(error.message || 'Could not create teacher account. Check the backend connection and try again.');
        } finally {
            setCreatingTeacher(false);
        }
    }

    async function handleLogout() {
        const { error } = await supabase.auth.signOut({ scope: 'local' });
        if (error) {
            setActionError('Could not clear this session. Please try again.');
            return;
        }
        navigate('/admin', { replace: true });
    }

    const statusCounts = applications.reduce((counts, application) => {
        if (application.status in counts) counts[application.status] += 1;
        return counts;
    }, { Pending: 0, Approved: 0, Rejected: 0 });
    const assignedCount = applications.filter(application => Boolean(application.teacher_id)).length;
    const unassignedCount = applications.length - assignedCount;

    // Monthly analytics use UTC so month boundaries are consistent for every admin.
    const now = new Date();
    const monthlySubmissions = Array.from({ length: 6 }, (_, index) => {
        const monthDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 5 + index, 1));
        const key = `${monthDate.getUTCFullYear()}-${String(monthDate.getUTCMonth() + 1).padStart(2, '0')}`;
        return {
            key,
            label: monthDate.toLocaleDateString('en', { month: 'short', timeZone: 'UTC' }),
            count: applications.filter(application => {
                if (!application.created_at) return false;
                const submitted = new Date(application.created_at);
                return !Number.isNaN(submitted.getTime())
                    && `${submitted.getUTCFullYear()}-${String(submitted.getUTCMonth() + 1).padStart(2, '0')}` === key;
            }).length,
        };
    });
    const typeCounts = Object.entries(applications.reduce((counts, application) => {
        const type = application.application_type;
        if (!type) return counts;
        counts[type] = (counts[type] || 0) + 1;
        return counts;
    }, {})).sort(([a], [b]) => a.localeCompare(b));
    const urgencyCounts = Object.entries(applications.reduce((counts, application) => {
        const urgency = application.urgency;
        if (!urgency) return counts;
        counts[urgency] = (counts[urgency] || 0) + 1;
        return counts;
    }, {})).sort(([a], [b]) => a.localeCompare(b));
    const teacherWorkload = teachers.map(teacher => ({
        ...teacher,
        applicationCount: applications.filter(application => application.teacher_id === teacher.id).length,
    }));
    const maxMonthlyCount = Math.max(1, ...monthlySubmissions.map(month => month.count));
    const maxTypeCount = Math.max(1, ...typeCounts.map(([, count]) => count));
    const maxUrgencyCount = Math.max(1, ...urgencyCounts.map(([, count]) => count));
    const filteredApplications = applications.filter(application => {
        const searchText = filters.search.trim().toLocaleLowerCase();
        const matchesSearch = !searchText || [application.subject, application.description, application.students?.full_name, application.students?.student_number, application.teachers?.full_name]
            .some(value => String(value ?? '').toLocaleLowerCase().includes(searchText));
        const applicationDate = dateInputValue(application.created_at);
        return matchesSearch
            && (!filters.status || application.status === filters.status)
            && (!filters.type || application.application_type === filters.type)
            && (!filters.urgency || application.urgency === filters.urgency)
            && (!filters.teacher || (filters.teacher === 'unassigned' ? !application.teacher_id : application.teacher_id === filters.teacher))
            && (!filters.fromDate || applicationDate >= filters.fromDate)
            && (!filters.toDate || applicationDate <= filters.toDate);
    });
    const updateFilter = event => setFilters(current => ({ ...current, [event.target.name]: event.target.value }));
    const hasFilters = Object.values(filters).some(Boolean);

    return (
        <div className="admin-portal-layout">
            <aside className="admin-sidebar">
                <img className="admin-portal-logo" src={uetLogo} alt="University of Engineering and Technology Lahore" />
                <h2>Admin Portal</h2>
                <nav>
                    <button type="button" onClick={() => document.getElementById('admin-summary')?.scrollIntoView({ behavior: 'smooth' })}>Dashboard</button>
                    <button type="button" onClick={() => document.getElementById('manage-teachers')?.scrollIntoView({ behavior: 'smooth' })}>Manage Teachers</button>
                    <button type="button" onClick={() => document.getElementById('applications')?.scrollIntoView({ behavior: 'smooth' })}>Applications</button>
                </nav>
            </aside>
            <main className="admin-dashboard-page">
            <header className="admin-dashboard-header">
                <div>
                    <p className="admin-eyebrow">STUDENT APPLICATION TRACKER</p>
                    <h1>Application administration</h1>
                    <p className="admin-muted">Review requests and assign them to the appropriate teacher.</p>
                </div>
                <button className="admin-logout-button" type="button" onClick={handleLogout}>Log out</button>
            </header>

            <section id="admin-summary" className="admin-summary" aria-label="Application summary">
                <div className="admin-summary-card">
                    <span>Total applications</span>
                    <strong>{loading ? '…' : applications.length}</strong>
                </div>
                <div className="admin-summary-card">
                    <span>Pending applications</span>
                    <strong>{loading ? '…' : statusCounts.Pending}</strong>
                </div>
                <div className="admin-summary-card">
                    <span>Approved applications</span>
                    <strong>{loading ? '…' : statusCounts.Approved}</strong>
                </div>
                <div className="admin-summary-card">
                    <span>Rejected applications</span>
                    <strong>{loading ? '…' : statusCounts.Rejected}</strong>
                </div>
                <div className="admin-summary-card">
                    <span>Assigned applications</span>
                    <strong>{loading ? '…' : assignedCount}</strong>
                </div>
                <div className="admin-summary-card">
                    <span>Unassigned applications</span>
                    <strong>{loading ? '…' : unassignedCount}</strong>
                </div>
            </section>

            <section className="admin-analytics" aria-labelledby="admin-analytics-title">
                <div className="admin-analytics-heading">
                    <h2 id="admin-analytics-title">Application analytics</h2>
                    <p>Overview of all loaded applications. Search filters do not affect these metrics.</p>
                </div>
                {loading ? <p className="admin-analytics-empty">Loading analytics…</p> : loadError ? (
                    <p className="admin-analytics-empty">Analytics are unavailable until the dashboard data loads.</p>
                ) : applications.length === 0 ? (
                    <p className="admin-analytics-empty">No application data is available for analytics yet.</p>
                ) : <div className="admin-analytics-grid">
                    <section className="admin-analytics-card admin-monthly-chart" aria-labelledby="monthly-chart-title">
                        <h3 id="monthly-chart-title">Monthly submissions</h3>
                        <p className="admin-analytics-caption">Last 6 months, grouped by UTC submission month</p>
                        <div className="admin-monthly-bars" role="img" aria-label={`Monthly submissions: ${monthlySubmissions.map(month => `${month.label} ${month.count}`).join(', ')}`}>
                            {monthlySubmissions.map(month => <div className="admin-month-column" key={month.key}>
                                <strong>{month.count}</strong>
                                <div className="admin-month-track"><span style={{ height: `${(month.count / maxMonthlyCount) * 100}%` }} /></div>
                                <span className="admin-month-label">{month.label}</span>
                            </div>)}
                        </div>
                    </section>
                    <section className="admin-analytics-card" aria-labelledby="type-chart-title">
                        <h3 id="type-chart-title">Application type distribution</h3>
                        {typeCounts.length === 0 ? <p className="admin-analytics-empty">No application types to show.</p> : <ul className="admin-distribution-list">
                            {typeCounts.map(([label, count]) => <li key={label}>
                                <div className="admin-distribution-label"><span>{label}</span><strong>{count}</strong></div>
                                <div className="admin-distribution-track"><span style={{ width: `${(count / maxTypeCount) * 100}%` }} /></div>
                            </li>)}
                        </ul>}
                    </section>
                    <section className="admin-analytics-card" aria-labelledby="urgency-chart-title">
                        <h3 id="urgency-chart-title">Urgency distribution</h3>
                        {urgencyCounts.length === 0 ? <p className="admin-analytics-empty">No urgency values to show.</p> : <ul className="admin-distribution-list">
                            {urgencyCounts.map(([label, count]) => <li key={label}>
                                <div className="admin-distribution-label"><span>{label}</span><strong>{count}</strong></div>
                                <div className="admin-distribution-track urgency"><span style={{ width: `${(count / maxUrgencyCount) * 100}%` }} /></div>
                            </li>)}
                        </ul>}
                    </section>
                    <section className="admin-analytics-card admin-workload-card" aria-labelledby="teacher-workload-title">
                        <h3 id="teacher-workload-title">Teacher workload</h3>
                        {teacherWorkload.length === 0 ? <p className="admin-analytics-empty">No teachers are available.</p> : <ul className="admin-workload-list">
                            {teacherWorkload.map(teacher => <li key={teacher.id}>
                                <span>{teacher.full_name}</span><strong>{teacher.applicationCount}</strong>
                            </li>)}
                        </ul>}
                    </section>
                </div>}
            </section>

            <section id="manage-teachers" className="admin-manage-teachers">
                <div className="admin-panel-heading">
                    <div>
                        <h2>Manage teachers</h2>
                        <p>Create an authorized teacher account. Public teacher registration is not available.</p>
                    </div>
                </div>

                {teacherFormNotice && <p className="admin-notice" role="status">{teacherFormNotice}</p>}
                {teacherFormError && <p className="admin-error" role="alert">{teacherFormError}</p>}

                <form className="admin-teacher-form" onSubmit={handleCreateTeacher}>
                    <label>
                        Full name
                        <input name="full_name" value={teacherForm.full_name} onChange={updateTeacherForm} autoComplete="name" maxLength={120} required />
                    </label>
                    <label>
                        Teacher number
                        <input name="teacher_number" value={teacherForm.teacher_number} onChange={updateTeacherForm} maxLength={50} required />
                    </label>
                    <label>
                        Department
                        <input name="department" value={teacherForm.department} onChange={updateTeacherForm} maxLength={120} required />
                    </label>
                    <label>
                        Email address
                        <input name="email" type="email" value={teacherForm.email} onChange={updateTeacherForm} autoComplete="email" required />
                    </label>
                    <label>
                        Temporary password
                        <input name="temporary_password" type="password" value={teacherForm.temporary_password} onChange={updateTeacherForm} autoComplete="new-password" minLength={8} required />
                    </label>
                    <button className="admin-primary-button" type="submit" disabled={creatingTeacher}>
                        {creatingTeacher ? 'Creating teacher…' : 'Create teacher account'}
                    </button>
                </form>

                <div className="admin-teacher-list">
                    <h3>Provisioned teachers</h3>
                    {loading ? (
                        <p className="admin-empty-state">Loading teacher list…</p>
                    ) : loadError ? (
                        <p className="admin-secondary-text">Teacher list is unavailable until the dashboard refresh succeeds.</p>
                    ) : teachers.length === 0 ? (
                        <p className="admin-empty-state">No teacher accounts have been provisioned yet.</p>
                    ) : (
                        <ul>
                            {teachers.map(teacher => (
                                <li key={teacher.id}>
                                    <strong>{teacher.full_name}</strong>
                                    <span>{teacher.teacher_number} · {teacher.department || 'Department not set'}</span>
                                </li>
                            ))}
                        </ul>
                    )}
                </div>
            </section>

            <section id="applications" className="admin-applications-panel">
                <div className="admin-panel-heading">
                    <div>
                        <h2>Submitted applications</h2>
                        <p>Application status is read-only here. Teachers make decisions.</p>
                    </div>
                    <button className="admin-refresh-button" type="button" onClick={loadDashboard} disabled={loading}>
                        {loading ? 'Loading…' : 'Refresh'}
                    </button>
                </div>

                {notice && <p className="admin-notice" role="status">{notice}</p>}
                {actionError && <p className="admin-error" role="alert">{actionError}</p>}
                {loadError && (
                    <div className="admin-error-block" role="alert">
                        <p>{loadError}</p>
                        <button className="admin-refresh-button" type="button" onClick={loadDashboard}>Try again</button>
                    </div>
                )}
                {!loadError && !loading && applications.length > 0 && <div className="application-filters" role="search" aria-label="Filter applications">
                    <label>Search<input name="search" value={filters.search} onChange={updateFilter} placeholder="Subject, student, description, teacher" /></label>
                    <label>Status<select name="status" value={filters.status} onChange={updateFilter}><option value="">All statuses</option>{['Pending', 'Approved', 'Rejected'].map(value => <option key={value}>{value}</option>)}</select></label>
                    <label>Application type<select name="type" value={filters.type} onChange={updateFilter}><option value="">All types</option>{[...new Set(applications.map(app => app.application_type).filter(Boolean))].sort().map(value => <option key={value}>{value}</option>)}</select></label>
                    <label>Urgency<select name="urgency" value={filters.urgency} onChange={updateFilter}><option value="">All urgency levels</option>{[...new Set(applications.map(app => app.urgency).filter(Boolean))].sort().map(value => <option key={value}>{value}</option>)}</select></label>
                    <label>Assigned teacher<select name="teacher" value={filters.teacher} onChange={updateFilter}><option value="">All teachers</option><option value="unassigned">Unassigned</option>{teachers.map(teacher => <option key={teacher.id} value={teacher.id}>{teacher.full_name}</option>)}</select></label>
                    <label>From date<input type="date" name="fromDate" value={filters.fromDate} onChange={updateFilter} /></label>
                    <label>To date<input type="date" name="toDate" value={filters.toDate} onChange={updateFilter} /></label>
                    {hasFilters && <button type="button" className="application-filter-clear" onClick={() => setFilters({ search: '', status: '', type: '', urgency: '', teacher: '', fromDate: '', toDate: '' })}>Clear filters</button>}
                </div>}
                {!loadError && loading && <p className="admin-empty-state">Loading applications…</p>}
                {!loadError && !loading && applications.length === 0 && (
                    <p className="admin-empty-state">There are no submitted applications yet.</p>
                )}
                {!loadError && !loading && applications.length > 0 && filteredApplications.length === 0 && <p className="admin-empty-state">No applications match your search and filters. Adjust or clear the filters to see applications.</p>}
                {!loadError && !loading && filteredApplications.length > 0 && (
                    <div className="admin-table-wrap">
                        <table className="admin-applications-table">
                            <thead>
                                <tr>
                                    <th>Student</th>
                                    <th>Application</th>
                                    <th>Urgency</th>
                                    <th>Submitted</th>
                                    <th>Status</th>
                                    <th>Assigned teacher</th>
                                </tr>
                            </thead>
                            <tbody>
                                {filteredApplications.map(application => (
                                    <tr key={application.id}>
                                        <td>
                                            <strong>{application.students?.full_name || 'Student details unavailable'}</strong>
                                            <span className="admin-secondary-text">{application.students?.student_number || '—'}</span>
                                            <span className="admin-secondary-text">
                                                {[application.students?.department, application.students?.semester ? `Semester ${application.students.semester}` : null].filter(Boolean).join(' · ') || '—'}
                                            </span>
                                        </td>
                                        <td>
                                            <strong>{application.application_type}</strong>
                                            <span className="admin-secondary-text">{application.subject}</span>
                                            <span className="admin-description">{application.description}</span>
                                        </td>
                                        <td>{application.urgency}</td>
                                        <td>{formatDate(application.created_at)}</td>
                                        <td>
                                            <span className={`admin-status admin-status-${String(application.status).toLowerCase()}`}>
                                                {application.status}
                                            </span>
                                        </td>
                                        <td>
                                            <div className="admin-assignment-control">
                                                <select
                                                    aria-label={`Assign ${application.application_type} to a teacher`}
                                                    value={assignmentValues[application.id] ?? ''}
                                                    onChange={event => setAssignmentValues(current => ({ ...current, [application.id]: event.target.value }))}
                                                    disabled={teachers.length === 0 || assigningId === application.id}
                                                >
                                                    <option value="">{teachers.length ? 'Choose a teacher' : 'No teachers available'}</option>
                                                    {teachers.map(teacher => (
                                                        <option key={teacher.id} value={teacher.id}>
                                                            {teacher.full_name} ({teacher.teacher_number})
                                                        </option>
                                                    ))}
                                                </select>
                                                <button
                                                    type="button"
                                                    onClick={() => handleAssignment(application)}
                                                    disabled={!assignmentValues[application.id] || assignmentValues[application.id] === application.teacher_id || assigningId === application.id}
                                                >
                                                    {assigningId === application.id ? 'Saving…' : application.teacher_id ? 'Reassign' : 'Assign'}
                                                </button>
                                            </div>
                                            {application.teacher_id && (
                                                <span className="admin-secondary-text admin-current-assignment">
                                                    Current: {application.teachers?.full_name || 'Assigned teacher'}
                                                </span>
                                            )}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </section>
            </main>
        </div>
    );
}

export default AdminDashboard;
