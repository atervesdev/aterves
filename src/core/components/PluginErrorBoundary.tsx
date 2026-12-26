import { Component, type ErrorInfo, type ReactNode } from "react";
import { AlertTriangle, RotateCcw, ShieldOff } from "lucide-react";

interface PluginErrorBoundaryProps {
  pluginId: string;
  pluginName?: string;
  inline?: boolean;
  canDisable?: boolean;
  onDisable?: (pluginId: string) => void;
  children: ReactNode;
}

interface PluginErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class PluginErrorBoundary extends Component<
  PluginErrorBoundaryProps,
  PluginErrorBoundaryState
> {
  state: PluginErrorBoundaryState = {
    hasError: false,
    message: "",
  };

  static getDerivedStateFromError(error: Error): PluginErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || String(error) || "Unknown plugin error",
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error(
      `[plugin:${this.props.pluginId}] crashed:`,
      error,
      info.componentStack
    );
  }

  private handleReset = () => {
    this.setState({ hasError: false, message: "" });
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const label = this.props.pluginName || this.props.pluginId;

    if (this.props.inline) {
      return (
        <button
          type="button"
          onClick={this.handleReset}
          title={`${label} crashed: ${this.state.message} (click to retry)`}
          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[2px] font-mono-tech text-[10px] hover:bg-[var(--bg-hover)] cursor-pointer"
          style={{ color: "var(--danger, #e5484d)" }}
        >
          <AlertTriangle className="w-3 h-3 shrink-0" />
          <span className="truncate max-w-[120px]">{label} error</span>
        </button>
      );
    }

    return (
      <div
        className="flex-1 flex items-center justify-center p-6"
        style={{ backgroundColor: "var(--bg-canvas)" }}
      >
        <div
          className="max-w-md w-full border rounded-[3px] p-5 space-y-3"
          style={{
            borderColor: "var(--rule-strong)",
            backgroundColor: "var(--bg-surface)",
          }}
        >
          <div className="flex items-center gap-2.5">
            <AlertTriangle
              className="w-4 h-4 shrink-0"
              style={{ color: "var(--danger, #e5484d)" }}
            />
            <span
              className="text-[13px] font-medium"
              style={{ color: "var(--ink-primary)" }}
            >
              Plugin &ldquo;{label}&rdquo; encountered an error
            </span>
          </div>
          <p
            className="font-mono-tech text-[11px] p-2.5 border rounded-[2px] break-words"
            style={{
              borderColor: "var(--rule)",
              backgroundColor: "var(--bg-elevated)",
              color: "var(--ink-muted)",
            }}
          >
            {this.state.message}
          </p>
          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={this.handleReset}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 border rounded-[2px] font-mono-tech text-[10px] uppercase tracking-[0.08em] hover:bg-[var(--bg-hover)] cursor-pointer"
              style={{
                borderColor: "var(--rule)",
                color: "var(--ink-primary)",
              }}
            >
              <RotateCcw className="w-3 h-3" />
              Retry
            </button>
            {this.props.canDisable && this.props.onDisable && (
              <button
                type="button"
                onClick={() => this.props.onDisable?.(this.props.pluginId)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 border rounded-[2px] font-mono-tech text-[10px] uppercase tracking-[0.08em] hover:bg-[var(--bg-hover)] cursor-pointer"
                style={{
                  borderColor: "var(--danger, #e5484d)",
                  color: "var(--danger, #e5484d)",
                }}
              >
                <ShieldOff className="w-3 h-3" />
                Disable Plugin
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }
}
