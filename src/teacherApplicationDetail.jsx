import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { supabase } from './lib/supabaseClient';
import { readApplicationAnalysisCache, readLegacyApplicationSummary } from './lib/applicationAnalysisCache.js';
import uetLogo from './assets/logo.png';
import './tdashboard.css';

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '');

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
    const [aiAnalysis, setAiAnalysis] = useState(null);
    const [analysisWarnings, setAnalysisWarnings] = useState([]);
    const [summaryLoading, setSummaryLoading] = useState(false);
    const [analysisError, setAnalysisError] = useState('');
    const analysisRequestInFlight = useRef(false);
    const decisionRequestInFlight = useRef(false);

    useEffect(() => {
        let active = true;
        async function load() {
            setAttachments([]);
            setAttachmentsError('');
            setAttachmentsLoading(true);
            setDownloadErrors({});
            setAiAnalysis(null);
            setAnalysisWarnings([]);
            setAnalysisError('');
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
                    .select('id, assigned_to, application_type, subject, content, status, created_at, ai_category, ai_summary, students(full_name, student_number)')
                    .eq('id', id)
                    .eq('assigned_to', auth.user.id)
                    .maybeSingle();
                if (applicationError) throw applicationError;
                if (!data) throw new Error('Application not found or it is not assigned to your account.');
                if (active) {
                    setTeacherId(teacher.id);
                    setApplication(data);
                    const savedAnalysis = readApplicationAnalysisCache(data.ai_summary);
                    setAiAnalysis(savedAnalysis?.analysis || null);
                    setAnalysisWarnings(savedAnalysis?.document_warnings || []);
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

    async function analyzeApplication() {
        if (analysisRequestInFlight.current || !application?.id) return;

        analysisRequestInFlight.current = true;
        setSummaryLoading(true);
        setAnalysisError('');

        try {
            const { data: { session } } = await supabase.auth.getSession();
            if (!session?.access_token) {
                throw new Error('Your session has expired. Sign in again and retry the analysis.');
            }

            const analysisResponse = await fetch(`${API_BASE_URL}/api/analyze-application`, {
                method: 'POST',
                headers: {
                    Authorization: `Bearer ${session.access_token}`,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({ application_id: application.id }),
            });
            const result = await analysisResponse.json().catch(() => ({}));
            if (!analysisResponse.ok) {
                throw new Error(result.error || 'Could not analyze this application. Please retry.');
            }
            if (!result.analysis || typeof result.analysis !== 'object') {
                throw new Error('The analysis response was incomplete. Please retry.');
            }

            setAiAnalysis(result.analysis);
            setAnalysisWarnings(result.document_warnings || []);
        } catch (err) {
            setAnalysisError(err.message || 'Could not analyze this application. Please retry.');
        } finally {
            analysisRequestInFlight.current = false;
            setSummaryLoading(false);
        }
    }

    function renderAnalysisList(items) {
        const entries = Array.isArray(items) ? items.filter(item => typeof item === 'string' && item.trim()) : [];
        return entries.length
            ? <ul>{entries.map((item, index) => <li key={`${index}-${item}`}>{item}</li>)}</ul>
            : <p>None identified.</p>;
    }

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
        if (decisionRequestInFlight.current || saving || statusCheckNeeded) return;
        decisionRequestInFlight.current = true;
        setError('');
        setSuccess('');
        const responseText = response.trim() || null;
        setSaving(true);
        let rpcStatus = null;
        try {
            const { data: decidedStatus, error: rpcError, status: responseStatus } = await supabase.rpc('submit_teacher_application_response', {
                p_application_id: application.id,
                p_response_text: responseText,
                p_decision: status,
            });
            rpcStatus = responseStatus;
            if (rpcError) throw rpcError;
            setApplication(current => ({ ...current, status: decidedStatus }));
            setResponse('');
            try {
                const refreshed = await refreshApplicationStatus();
                setSuccess(`Application ${refreshed.status.toLowerCase()} and response saved.`);
            } catch (refreshError) {
                setSuccess(`Application ${status.toLowerCase()} and response saved.`);
                setError(`The decision was saved, but the application status could not be refreshed: ${refreshError.message || 'Unknown refresh error.'}`);
            }
        } catch (err) {
            const uncertainTransportResult = rpcStatus === 0 || (rpcStatus == null && !err?.code);
            if (!uncertainTransportResult) {
                if (err?.code === 'P0001') {
                    setError(err.message || 'The application could not be decided. Refresh it and try again.');
                } else if (err?.code === '23505') {
                    setError(`A response has already been submitted for this application. Refresh the application status. ${err.message || ''}`.trim());
                } else if (rpcStatus === 401 || rpcStatus === 403 || err?.code === '42501') {
                    setError(`Your account is not authorized to submit a decision for this application. ${err.message || ''}`.trim());
                } else {
                    const diagnosticValue = value => {
                        if (value == null || value === '') return '(none)';
                        return typeof value === 'string' ? value : JSON.stringify(value);
                    };
                    setError([
                        'The response could not be submitted. Check the application status and try again.',
                        `Supabase error.message: ${diagnosticValue(err?.message)}`,
                        `Supabase error.code: ${diagnosticValue(err?.code)}`,
                        `Supabase error.details: ${diagnosticValue(err?.details)}`,
                        `Supabase error.hint: ${diagnosticValue(err?.hint)}`,
                    ].join(' | '));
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
                setError(`The submission result is uncertain and the current status could not be refreshed. Check the application status before retrying. ${err.message || ''}`.trim());
            }
        } finally {
            decisionRequestInFlight.current = false;
            setSaving(false);
        }
    }

    async function refreshApplicationStatus() {
        const { data, error: refreshError } = await supabase
            .from('applications')
            .select('id, assigned_to, status')
            .eq('id', id)
            .eq('assigned_to', teacherId)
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

    async function handleLogout() {
        const confirmed = window.confirm('Are you sure you want to log out?');
        if (!confirmed) return;

        await supabase.auth.signOut({ scope: 'local' });
        navigate('/teacher', { replace: true });
    }

    return <div className="teacher-dashboard">
        <aside className="teacher-sidebar">
            <div className="teacher-brand">
                <img src={uetLogo} alt="UET Logo" />
                <div><h2>UET Portal</h2><span>Teacher Panel</span></div>
            </div>
            <nav className="teacher-nav" aria-label="Teacher navigation">
                <Link to="/tdashboard" className="teacher-nav-link"><span>▦</span> Dashboard</Link>
                <Link to="/tdashboard/all-applications" className="teacher-nav-link active" aria-current="page"><span>▤</span> Applications</Link>
            </nav>
            <div className="teacher-sidebar-bottom">
                <button type="button" className="teacher-logout" onClick={handleLogout}>
                    <span>↪</span> Logout
                </button>
            </div>
        </aside>
        <main className="teacher-main">
                <header className="teacher-header"><div><h1>Application Review</h1><p>Read the AI summary, write a response, then record your decision.</p></div></header>
            <section className="teacher-detail-card">
                {loading ? <p>Loading application...</p> : error && !application ? <p className="teacher-message-error" role="alert">{error}</p> : application && <>
                    <h2>{application.subject} <span className={`teacher-status ${(application.status || '').toLowerCase()}`}>{application.status}</span></h2>
                    <dl className="teacher-detail-grid">
                        <div><dt>Application type</dt><dd>{application.application_type}</dd></div>
                        <div><dt>Student</dt><dd>{application.students?.full_name || 'Student'}</dd></div>
                        <div><dt>Registration number</dt><dd>{application.students?.student_number || '—'}</dd></div>
                        <div><dt>Submitted</dt><dd>{new Date(application.created_at).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}</dd></div>
                        <div>
                            <dt id="teacher-attachments-title">Attachments</dt>
                            <dd>
                                <section className="teacher-detail-attachments" aria-labelledby="teacher-attachments-title">
                                    {attachmentsLoading ? <p>Loading documents...</p> : attachmentsError ? (
                                        <p className="teacher-attachments-error" role="alert">{attachmentsError}</p>
                                    ) : attachments.length === 0 ? <p>No documents attached.</p> : (
                                        <ul>
                                            {attachments.map(attachment => <li key={attachment.path}>
                                                <div>
                                                    <strong>{attachment.name}</strong>
                                                    <span>{formatAttachmentSize(attachment.size)}</span>
                                                </div>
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
                            </dd>
                        </div>
                    </dl>
                    <section className="teacher-ai-summary-panel" aria-label="AI application summary">
                        <h3>AI Application Intelligence</h3>
                        {!aiAnalysis && application.ai_category && <>
                            <h4>Saved category</h4>
                            <p>{application.ai_category}</p>
                        </>}
                        {!aiAnalysis && readLegacyApplicationSummary(application.ai_summary) && <>
                            <h4>Saved summary</h4>
                            <p>{readLegacyApplicationSummary(application.ai_summary)}</p>
                        </>}
                        <h4>AI Summary</h4>
                        {!aiAnalysis && <button
                            type="button"
                            className="teacher-detail-link"
                            onClick={analyzeApplication}
                            disabled={summaryLoading}
                            aria-busy={summaryLoading}
                        >
                            {summaryLoading
                                ? 'Analyzing application…'
                                : aiAnalysis
                                    ? 'Regenerate Analysis'
                                    : analysisError
                                        ? 'Retry Analysis'
                                        : 'Analyze Application'}
                        </button>}
                        {analysisError && <p className="teacher-message-error" role="alert">{analysisError}</p>}
                        {summaryLoading && <p role="status">Analyzing the application text…</p>}
                        {analysisWarnings.map((item, index) => <p className="teacher-message-warning" role="status" key={`${item.code}-${index}`}>{item.message}</p>)}
                        {aiAnalysis && !summaryLoading && <div className="teacher-ai-analysis-results" aria-live="polite">
                            <h4>Application summary</h4>
                            <p>{aiAnalysis.application_summary || 'No summary was returned.'}</p>
                            <h4>Main issue</h4>
                            <p>{aiAnalysis.main_issue || 'No main issue was identified.'}</p>
                            <h4>Detected category</h4>
                            <p>{aiAnalysis.detected_category || 'Not identified.'}</p>
                            <h4>Recommendations</h4>
                            {renderAnalysisList(aiAnalysis.recommended_next_steps)}
                            <h4>Important information</h4>
                            {renderAnalysisList(aiAnalysis.important_information)}
                            <h4>Missing information</h4>
                            {renderAnalysisList(aiAnalysis.missing_information)}
                            <h4>Unclear details</h4>
                            {renderAnalysisList(aiAnalysis.unclear_details)}
                            <h4>Suggested questions</h4>
                            {renderAnalysisList(aiAnalysis.suggested_questions)}
                            <h4>Recommended urgency</h4>
                            <p>{aiAnalysis.urgency_recommendation || 'Normal'}</p>
                            <h4>Urgency reasoning</h4>
                            <p>{aiAnalysis.urgency_reasoning || 'No urgency reason was returned.'}</p>
                        </div>}
                    </section>
                    {application.status === 'Pending' ? <div className="teacher-response-form">
                        <label htmlFor="teacher-response">Your response (optional)</label>
                        <textarea id="teacher-response" rows="6" value={response} onChange={event => setResponse(event.target.value)} disabled={saving} placeholder="Write an optional response for the student…" />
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
