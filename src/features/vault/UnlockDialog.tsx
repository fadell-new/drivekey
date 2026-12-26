import { useI18n } from '../../i18n';
import { useApp } from '../../state/AppContext';
import { Callout, Modal } from '../../components/ui';
import { VaultForm } from './VaultForm';

/** Global Vault unlock / setup dialog, mounted once by the app shell. */
export function UnlockDialog() {
  const { t } = useI18n();
  const app = useApp();
  const vault = app.status?.vault ?? null;
  const setup = Boolean(vault && !vault.initialized);
  const emergency = Boolean(vault?.emergencyLocked);

  return (
    <Modal
      open={app.unlockDialogOpen}
      onClose={app.closeUnlock}
      title={setup ? t('vault.setupTitle') : t('vault.unlockTitle')}
      description={app.unlockReason ?? (setup ? t('vault.setupSubtitle') : t('vault.unlockSubtitle'))}
    >
      {emergency ? (
        <div className="mb-4">
          <Callout tone="danger">{t('vault.emergencyNotice')}</Callout>
        </div>
      ) : null}
      <VaultForm
        mode={setup ? 'setup' : 'unlock'}
        onSuccess={() => {
          app.closeUnlock();
          void app.refreshAll();
          app.notify('ok', t(setup ? 'vault.initializedToast' : 'vault.unlockedToast'));
        }}
      />
    </Modal>
  );
}
