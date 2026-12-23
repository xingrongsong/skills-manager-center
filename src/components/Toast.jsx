import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";

const icons = {
  success: CheckCircle2,
  error: AlertCircle,
  info: Info,
};

export default function ToastStack({ toasts, onDismiss }) {
  return (
    <div className="toast-stack" aria-live="polite">
      {toasts.map((toast) => {
        const Icon = icons[toast.type] || Info;
        return (
          <div key={toast.id} className={`toast toast-${toast.type}`}>
            <Icon size={19} />
            <span>{toast.message}</span>
            <button
              type="button"
              className="icon-button subtle"
              onClick={() => onDismiss(toast.id)}
              aria-label="关闭提示"
            >
              <X size={15} />
            </button>
          </div>
        );
      })}
    </div>
  );
}
