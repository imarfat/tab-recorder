import { createRoot } from 'react-dom/client';
import { Popup } from './Popup';
import { RecordingsPage, SettingsPage } from './Pages';
import { PrivacyPage } from './PrivacyPage';
import './styles.css';

const page = location.pathname;
document.body.className = page.endsWith('popup.html')
  ? 'popup-body'
  : 'page-body';
createRoot(document.getElementById('root')!).render(
  page.endsWith('recordings.html') ? (
    <RecordingsPage />
  ) : page.endsWith('settings.html') ? (
    <SettingsPage />
  ) : page.endsWith('privacy.html') ? (
    <PrivacyPage />
  ) : (
    <Popup />
  ),
);
