import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { supabase } from './lib/supabaseClient';
import './sdashboard.css';

function formatDate(value) {
    return new Date(value).toLocaleString('en-GB', {
        day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
    });
}

function formatFileSize(size) {
    if (!Number.isFinite(size)) return 'Size unavailable';
    return size < 1024 * 1024 ? `${(size / 1024).toFixed(0)} KB` : `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

function StudentApplicationDetail() {
    const { id } = useParams();
    const navigate = useNavigate();
    const [application, setApplication] = useState(null);
    const [responses, setResponses] = useState([]);
    const [attachments, setAttachments] = useState([]);
    const [attachmentsLoading, setAttachmentsLoading] = useState(true);
    const [attachmentsError, setAttachmentsError] = useState('');
    const [downloadingPath, setDownloadingPath] = useState('');
    const [downloadErrors, setDownloadErrors] = useState({});
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');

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
                    navigate('/student', { replace: true });
                    return;
                }
                const { data, error: applicationError } = await supabase
                    .from('applications')
                    .select('id, application_type, subject, description, created_at, teacher_id, status')
                    .eq('id', id)
                    .eq('student_id', auth.user.id)
                    .maybeSingle();
                if (applicationError) throw applicationError;
                if (!data) throw new Error('Application not found.');

                const { data: responseData, error: responseError } = await supabase
                    .from('responses')
                    .select('response_text, decision_text, created_at')
                    .eq('application_id', data.id)
                    .order('created_at', { ascending: false });
                if (responseError) throw responseError;
                if (active) {
                    setApplication(data);
                    setResponses(responseData ?? []);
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
            } catch (loadError) {
                if (active) setError(loadError.message || 'Could not load this application.');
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

    const latestResponse = responses[0] ?? null;
    const isFinal = application?.status === 'Approved' || application?.status === 'Rejected';
    const hasTeacher = Boolean(application?.teacher_id);
    const timeline = application ? [
        { label: 'Submitted', state: 'complete', detail: `Submitted ${formatDate(application.created_at)}` },
        {
            label: 'Assigned to Teacher',
            state: hasTeacher ? 'complete' : 'pending',
            detail: hasTeacher ? `Assigned teacher ID: ${application.teacher_id}` : 'Waiting for a teacher to be assigned.',
        },
        {
            label: 'Under Review',
            state: isFinal ? 'complete' : hasTeacher ? 'current' : 'pending',
            detail: isFinal ? 'Review completed.' : hasTeacher ? 'Your assigned teacher is reviewing this application.' : 'Begins after a teacher is assigned.',
        },
        {
            label: 'Final Decision',
            state: isFinal ? 'complete' : 'pending',
            detail: isFinal
                ? `${application.status}${latestResponse?.decision_text ? ` — ${latestResponse.decision_text}` : ''}${latestResponse?.created_at ? ` · ${formatDate(latestResponse.created_at)}` : ''}`
                : 'Waiting for the teacher’s decision.',
        },
    ] : [];

    return <div className="student-dashboard">
        <aside className="student-sidebar"><h2>Student Portal</h2><nav>
            <Link to="/sdashboard">Dashboard</Link>
            <Link to="/new-application">New Application</Link>
        </nav></aside>
        <main className="student-main">
            <header className="student-header"><div><h1>Application Details</h1><p>Review your submitted application and teacher response.</p></div></header>
            <section className="student-detail-card">
                {loading ? <p>Loading application...</p> : error ? <p className="student-detail-error" role="alert">{error}</p> : application && <>
                    <h2>{application.subject || application.application_type}</h2>
                    <dl className="student-detail-grid">
                        <div><dt>Application type</dt><dd>{application.application_type}</dd></div>
                        <div><dt>Submitted</dt><dd>{formatDate(application.created_at)}</dd></div>
                        <div><dt>Current status</dt><dd><span className={`status ${(application.status || '').toLowerCase()}`}>{application.status}</span></dd></div>
                    </dl>
                    <div className="student-detail-description"><h3>Description</h3><p>{application.description}</p></div>
                    <section className="student-status-timeline" aria-label="Application status timeline">
                        <h3>Status Timeline</h3>
                        <ol>
                            {timeline.map((stage, index) => <li className={`timeline-${stage.state}`} key={stage.label}>
                                <span className="timeline-marker" aria-hidden="true">{stage.state === 'complete' ? '✓' : index + 1}</span>
                                <div><h4>{stage.label}{index === 3 && isFinal ? `: ${application.status}` : ''}</h4><p>{stage.detail}</p></div>
                            </li>)}
                        </ol>
                    </section>
                    <section className="student-attachments" aria-labelledby="student-attachments-title">
                        <h3 id="student-attachments-title">Attachments</h3>
                        {attachmentsLoading ? <p>Loading documents...</p> : attachmentsError ? (
                            <p className="student-attachments-error" role="alert">{attachmentsError}</p>
                        ) : attachments.length === 0 ? <p>No documents attached.</p> : (
                            <ul>
                                {attachments.map(attachment => <li key={attachment.path}>
                                    <div><strong>{attachment.name}</strong><span>{formatFileSize(attachment.size)}</span></div>
                                    <button
                                        type="button"
                                        onClick={() => downloadAttachment(attachment)}
                                        disabled={Boolean(downloadingPath)}
                                    >
                                        {downloadingPath === attachment.path ? 'Downloading...' : 'Download'}
                                    </button>
                                    {downloadErrors[attachment.path] && <p className="student-attachments-error" role="alert">{downloadErrors[attachment.path]}</p>}
                                </li>)}
                            </ul>
                        )}
                    </section>
                    <div className="student-response-list"><h3>Teacher response</h3>
                        {responses.length === 0 ? <p>No teacher response yet. Your application is awaiting review.</p> : responses.map((item, index) => <article className="student-response-item" key={`${item.created_at}-${index}`}>
                            <dl className="student-detail-grid">
                                <div><dt>Decision</dt><dd>{item.decision_text || '—'}</dd></div>
                                <div><dt>Response date</dt><dd>{formatDate(item.created_at)}</dd></div>
                            </dl>
                            <h4>Response</h4><p>{item.response_text || 'No written response provided.'}</p>
                        </article>)}
                    </div>
                </>}
                <Link to="/sdashboard" className="teacher-view-btn">Back to dashboard</Link>
            </section>
        </main>
    </div>;
}

export default StudentApplicationDetail;
