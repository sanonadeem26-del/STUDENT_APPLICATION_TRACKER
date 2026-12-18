import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabaseClient.js';
import './notificationBell.css';

function formatNotificationDate(value) {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? '' : date.toLocaleString('en-GB', {
        day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
    });
}

function NotificationBell({ role }) {
    const navigate = useNavigate();
    const [userId, setUserId] = useState(null);
    const [notifications, setNotifications] = useState([]);
    const [unreadCount, setUnreadCount] = useState(0);
    const [open, setOpen] = useState(false);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');

    const refreshNotifications = useCallback(async (currentUserId) => {
        if (!currentUserId) return;
        setLoading(true);
        setError('');
        try {
            const [{ data, error: queryError }, { count, error: countError }] = await Promise.all([
                supabase
                .from('notifications')
                .select('id, application_id, title, message, created_at, read_at')
                .eq('recipient_id', currentUserId)
                .order('created_at', { ascending: false })
                .limit(30),
                supabase
                    .from('notifications')
                    .select('id', { count: 'exact', head: true })
                    .eq('recipient_id', currentUserId)
                    .is('read_at', null),
            ]);
            if (queryError) throw queryError;
            if (countError) throw countError;
            const rows = data ?? [];
            setNotifications(rows);
            setUnreadCount(count ?? 0);
        } catch (queryError) {
            setError(queryError.message || 'Notifications could not be loaded.');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        let active = true;
        supabase.auth.getUser().then(({ data, error: authError }) => {
            if (!active) return;
            if (authError || !data.user) return;
            setUserId(data.user.id);
            refreshNotifications(data.user.id);
        });
        return () => { active = false; };
    }, [refreshNotifications]);

    async function toggleList() {
        const nextOpen = !open;
        setOpen(nextOpen);
        if (nextOpen) await refreshNotifications(userId);
    }

    async function openNotification(notification) {
        if (!notification.read_at) {
            const readAt = new Date().toISOString();
            const { error: updateError } = await supabase
                .from('notifications')
                .update({ read_at: readAt })
                .eq('id', notification.id)
                .eq('recipient_id', userId)
                .is('read_at', null);
            if (updateError) {
                setError(updateError.message || 'This notification could not be marked as read.');
                return;
            }
            setNotifications(current => current.map(item => item.id === notification.id ? { ...item, read_at: readAt } : item));
            setUnreadCount(count => Math.max(0, count - 1));
        }
        setOpen(false);
        const detailPath = role === 'teacher' ? '/tdashboard/applications/' : '/sdashboard/applications/';
        navigate(`${detailPath}${notification.application_id}`);
    }

    return <div className="notification-bell-wrap">
        <button className="notification-bell-button" type="button" onClick={toggleList} aria-label={`Notifications${unreadCount ? `, ${unreadCount} unread` : ''}`} aria-expanded={open}>
            <span aria-hidden="true">🔔</span>
            {unreadCount > 0 && <span className="notification-unread-count">{unreadCount > 99 ? '99+' : unreadCount}</span>}
        </button>
        {open && <section className="notification-popover" aria-label="Notifications">
            <header><h2>Notifications</h2><button type="button" onClick={() => setOpen(false)} aria-label="Close notifications">×</button></header>
            {loading ? <p className="notification-empty">Loading notifications…</p> : error ? <p className="notification-error" role="alert">{error}</p> : notifications.length === 0 ? <p className="notification-empty">You have no notifications yet.</p> : <ul>
                {notifications.map(notification => <li key={notification.id}>
                    <button className={`notification-item${notification.read_at ? '' : ' is-unread'}`} type="button" onClick={() => openNotification(notification)}>
                        <strong>{notification.title}</strong><span>{notification.message}</span><time dateTime={notification.created_at}>{formatNotificationDate(notification.created_at)}</time>
                    </button>
                </li>)}
            </ul>}
        </section>}
    </div>;
}

export default NotificationBell;
