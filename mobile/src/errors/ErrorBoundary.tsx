import { Component, type ErrorInfo, type ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { reportError } from "./reportError";

interface Props {
  children: ReactNode;
  title?: string;
  message?: string;
  retryLabel?: string;
}

interface State {
  error: Error | null;
}

/** Catches render errors in the React tree and logs via reportError. */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    reportError(error, {
      area: "react",
      action: "render",
      extra: { componentStack: info.componentStack },
    });
  }

  private retry = (): void => {
    this.setState({ error: null });
  };

  render(): ReactNode {
    if (this.state.error) {
      return (
        <View style={styles.fallback}>
          <Text style={styles.title}>{this.props.title ?? "Something went wrong"}</Text>
          <Text style={styles.message}>
            {this.props.message ?? this.state.error.message ?? "An unexpected error occurred."}
          </Text>
          <Pressable style={styles.button} onPress={this.retry}>
            <Text style={styles.buttonText}>{this.props.retryLabel ?? "Try again"}</Text>
          </Pressable>
        </View>
      );
    }
    return this.props.children;
  }
}

const styles = StyleSheet.create({
  fallback: {
    flex: 1,
    backgroundColor: "#0f172a",
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  title: { color: "#f8fafc", fontSize: 18, fontWeight: "800", marginBottom: 8 },
  message: { color: "#94a3b8", fontSize: 14, textAlign: "center", marginBottom: 20 },
  button: {
    backgroundColor: "#3b82f6",
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 8,
  },
  buttonText: { color: "#fff", fontWeight: "700" },
});
