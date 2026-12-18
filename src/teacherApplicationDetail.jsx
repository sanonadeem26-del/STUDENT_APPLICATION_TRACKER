import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { supabase } from './lib/supabaseClient';
import './tdashboard.css';

function formatAttachmentSize(size) {
    if (!Number.isFinite(size)) return 'Size unavailable';
    return size < 1024 * 1024 ? `${(size / 1024).toFixed(0)} KB` : `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

function TeacherApplicationDetail() {
    const { id } = useParams();
    const navigate = useNavigate();
    const [application, setApplication] = useState(null);
    const [teacherId, setTeacherId] = useState('');
    const [response, setResponse] = useState('');
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    const [success, setSuccess] = useState('');
    const [statusCheckNeeded, setStatusCheckNeeded] = useState(false);
    const [statusCheckLoading, setStatusCheckLoading] = useState(false);
    const [uncertainDecision, setUncertainDecision] = useState('');
    const [attachments, setAttachments] = useState([]);
    const [attachmentsLoading, setAttachmentsLoading] = useState(true);
    const [attachmentsError, setAttachmentsError] = useState('');
    const [downloadingPath, setDownloadingPath] = useState('');
    const [downloadErrors, setDownloadErrors] = useState({});

    useEffect(() => {
        let active = true;
        async function load() {
            setAttachments([]);
            setAttachmentsError('');
            setAttachmentsLoading(true);
            setDownloadErrors({});
            try {
                const { data: auth, error: authError } = await supabase.auth.getUser();
                if (authError || !auth.user) {
                    navigate('/teacher', { replace: true });
                    return;
                }
                const { data: teacher, error: teacherError } = await supabase
                    .from('teachers').select('id').eq('id', auth.user.id).maybeSingle();
                if (teacherError) throw teacherError;
                if (!teacher) {
                    navigate('/teacher', { replace: true });
                    return;
                }
                const { data, error: applicationError } = await supabase
                    .from('applications')
                    .select('id, teacher_id, application_type, subject, description, status, created_at, students(full_name, student_number)')
                    .eq('id', id)
                    .eq('teacher_id', auth.user.id)
                    .maybeSingle();
                if (applicationError) throw applicationError;
                if (!data) throw new Error('Application not found or it is not assigned to your account.');
                if (active) {
                    setTeacherId(teacher.id);
                    setApplication(data);
                }

                try {
                    const { data: folders, error: foldersError } = await supabase.storage
                        .from('application-attachments')
                        .list(data.id, { limit: 100 });
                    if (foldersError) throw foldersError;

                    const attachmentFolders = (folders ?? []).filter(item => !item.id && !item.metadata);
                    const attachmentGroups = await Promise.all(attachmentFolders.map(async folder => {
                        const { data: files, error: filesError } = await supabase.storage
                            .from('application-attachments')
                            .list(`${data.id}/${folder.name}`, { limit: 100 });
                        if (filesError) throw filesError;
                        return (files ?? [])
                            .filter(file => file.id)
                            .map(file => ({
                                name: file.name,
                                path: `${data.id}/${folder.name}/${file.name}`,
                                size: file.metadata?.size,
                            }));
                    }));
                    if (active) setAttachments(attachmentGroups.flat());
                } catch (storageError) {
                    if (active) setAttachmentsError(storageError.message || 'Could not load documents for this application.');
                }
            } catch (err) {
                if (active) setError(err.message || 'Could not load this application.');
            } finally {
                if (active) {
                    setLoading(false);
                    setAttachmentsLoading(false);
                }
            }
        }
        load();
        return () => { active = false; };
    }, [id, navigate]);

    async function downloadAttachment(attachment) {
        setDownloadingPath(attachment.path);
        setDownloadErrors(current => ({ ...current, [attachment.path]: '' }));
        try {
            const { data, error: downloadError } = await supabase.storage
                .from('application-attachments')
                .download(attachment.path);
            if (downloadError) throw downloadError;
            if (!data) throw new Error('The document download returned no file.');

            const objectUrl = URL.createObjectURL(data);
            const link = document.createElement('a');
            link.href = objectUrl;
            link.download = attachment.name;
            document.body.appendChild(link);
            link.click();
            link.remove();
            window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
        } catch (downloadError) {
            setDownloadErrors(current => ({
                ...current,
                [attachment.path]: downloadError.message || 'Could not download this document. Please try again.',
            }));
        } finally {
            setDownloadingPath('');
        }
    }

    async function decide(status) {
        if (statusCheckNeeded) return;
        setError('');
        setSuccess('');
        if (!response.trim()) {
            setError('Please enter a response before submitting your decision.');
            return;
        }
        setSaving(true);
        let rpcStatus = null;
        try {
            const { data: decidedStatus, error: rpcError, status: responseStatus } = await supabase.rpc('submit_teacher_application_response', {
                p_application_id: application.id,
                p_response_text: response.trim(),
                p_decision: status,
            });
            rpcStatus = responseStatus;
            if (rpcError) throw rpcError;
            setApplication(current => ({ ...current, status: decidedStatus }));
            setSuccess(`Application ${status.toLowerCase()} and response saved.`);
            setResponse('');
        } catch (err) {
            const uncertainTransportResult = rpcStatus === 0 || (rpcStatus == null && !err?.code);
            if (!uncertainTransportResult) {
                if (err?.code === 'P0001') {
                    setError(err.message || 'The application could not be decided. Refresh it and try again.');
                } else if (err?.code === '23505') {
                    setError('A response has already been submitted for this application. Refresh the application status.');
                } else if (rpcStatus === 401 || rpcStatus === 403 || err?.code === '42501') {
                    setError('Your account is not authorized to submit a decision for this application.');
                } else {
                    setError('The response could not be submitted. Check the application status and try again.');
                }
                return;
            }

            setUncertainDecision(status);
            try {
                const refreshed = await refreshApplicationStatus();
                setStatusCheckNeeded(false);
                if (refreshed.status === status) {
                    setApplication(current => ({ ...current, status: refreshed.status }));
                    setSuccess(`Application ${status.toLowerCase()} and response saved.`);
                    setResponse('');
                } else if (refreshed.status === 'Pending') {
                    setError(`${err.message || 'Could not confirm the submission.'} The application is still Pending, so it is safe to retry.`);
                } else {
                    setError(`The application status is now ${refreshed.status}. Its current status has been refreshed.`);
                }
            } catch {
                setStatusCheckNeeded(true);
                setError('The submission result is uncertain and the current status could not be refreshed. Check the application status before retrying.');
            }
        } finally {
            setSaving(false);
        }
    }

    async function refreshApplicationStatus() {
        const { data, error: refreshError } = await supabase
            .from('applications')
            .select('id, teacher_id, status')
            .eq('id', id)
            .eq('teacher_id', teacherId)
            .maybeSingle();
        if (refreshError) throw refreshError;
        if (!data) throw new Error('Application is no longer assigned to your account.');
        setApplication(current => current ? { ...current, status: data.status } : current);
        return data;
    }

    async function checkUncertainStatus() {
        setStatusCheckLoading(true);
        setError('');
        try {
            const refreshed = await refreshApplicationStatus();
            setStatusCheckNeeded(false);
            if (uncertainDecision && refreshed.status === uncertainDecision) {
                setSuccess(`Application ${refreshed.status.toLowerCase()} and response saved.`);
                setResponse('');
            } else if (refreshed.status === 'Pending') {
                setError('The application is still Pending. It is safe to submit your decision again.');
            } else {
                setError(`The application has already been decided as ${refreshed.status}.`);
            }
        } catch (refreshError) {
            setStatusCheckNeeded(true);
            setError(refreshError.message || 'Could not refresh the application status.');
        } finally {
            setStatusCheckLoading(false);
        }
    }

    return <div className="teacher-dashboard">
        <aside className="teacher-sidebar"><h2>Teacher Portal</h2><nav>
            <Link to="/tdashboard">Dashboard</Link>
            <Link to="/teacher">Applications</Link>
        </nav></aside>
        <main className="teacher-main">
            <header className="teacher-header"><div><h1>Application Details</h1><p>Review the request and submit your decision.</p></div></header>
            <section className="teacher-detail-card">
                {loading ? <p>Loading application...</p> : error && !application ? <p className="teacher-message-error" role="alert">{error}</p> : application && <>
                    <h2>{application.subject} <span className={`teacher-status ${(application.status || '').toLowerCase()}`}>{application.status}</span></h2>
                    <dl className="teacher-detail-grid">
                        <div><dt>Application type</dt><dd>{application.application_type}</dd></div>
                        <div><dt>Student</dt><dd>{application.students?.full_name || 'Student'}</dd></div>
                        <div><dt>Registration number</dt><dd>{application.students?.student_number || '—'}</dd></div>
                        <div><dt>Submitted</dt><dd>{new Date(application.created_at).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}</dd></div>
                    </dl>
                    <div className="teacher-detail-description"><h3>Description</h3><p>{application.description}</p></div>
                    <section className="teacher-attachments" aria-labelledby="teacher-attachments-title">
                        <h3 id="teacher-attachments-title">Attachments</h3>
                        {attachmentsLoading ? <p>Loading documents...</p> : attachmentsError ? (
                            <p className="teacher-attachments-error" role="alert">{attachmentsError}</p>
                        ) : attachments.length === 0 ? <p>No documents attached.</p> : (
                            <ul>
                                {attachments.map(attachment => <li key={attachment.path}>
                                    <div><strong>{attachment.name}</strong><span>{formatAttachmentSize(attachment.size)}</span></div>
                                    <button
                                        type="button"
                                        onClick={() => downloadAttachment(attachment)}
                                        disabled={Boolean(downloadingPath)}
                                    >
                                        {downloadingPath === attachment.path ? 'Downloading...' : 'Download'}
                                    </button>
                                    {downloadErrors[attachment.path] && <p className="teacher-attachments-error" role="alert">{downloadErrors[attachment.path]}</p>}
                                </li>)}
                            </ul>
                        )}
                    </section>
                    {application.status === 'Pending' ? <div className="teacher-response-form">
                        <label htmlFor="teacher-response">Your response</label>
                        <textarea id="teacher-response" rows="6" value={response} onChange={event => setResponse(event.target.value)} disabled={saving} placeholder="Write a response for the student…" />
                        {error && <p className="teacher-message-error" role="alert">{error}</p>}
                        {success && <p className="teacher-message-success" role="status">{success}</p>}
                        {statusCheckNeeded && <button type="button" disabled={statusCheckLoading} onClick={checkUncertainStatus}>{statusCheckLoading ? 'Checking…' : 'Check application status'}</button>}
                        <div className="teacher-decision-actions"><button type="button" disabled={saving || statusCheckNeeded} onClick={() => decide('Approved')}>{saving ? 'Saving…' : 'Approve'}</button><button type="button" disabled={saving || statusCheckNeeded} onClick={() => decide('Rejected')}>{saving ? 'Saving…' : 'Reject'}</button></div>
                    </div> : <p className="teacher-message-success">This application has already been {application.status.toLowerCase()}.</p>}
                </>}
                <Link to="/tdashboard" className="teacher-view-btn">Back to dashboard</Link>
            </section>
        </main>
    </div>;
}

export default TeacherApplicationDetail;
