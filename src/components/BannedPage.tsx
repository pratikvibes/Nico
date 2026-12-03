import { ShieldOff, LogOut, AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";

interface BannedPageProps {
  userDisplayName: string;
  reason?: string;
  bannedBy?: string;
  onLogout: () => void;
}

const BannedPage = ({ userDisplayName, reason, bannedBy, onLogout }: BannedPageProps) => {
  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-4 relative overflow-hidden">
      {/* Animated background pattern */}
      <div className="seamless-pattern opacity-30" />
      
      {/* Red glow effect */}
      <div
        className="absolute pointer-events-none animate-pulse"
        style={{
          width: 600,
          height: 600,
          borderRadius: "50%",
          background: "radial-gradient(circle, hsl(0, 70%, 30% / 0.2) 0%, transparent 70%)",
          top: "50%",
          left: "50%",
          transform: "translate(-50%, -50%)",
        }}
      />

      <div className="w-full max-w-md relative z-10 text-center">
        {/* Lock icon */}
        <div className="mb-8">
          <div
            className="inline-flex items-center justify-center w-24 h-24 rounded-full mb-4 animate-bounce"
            style={{
              background: "rgba(220, 38, 38, 0.15)",
              border: "2px solid rgba(220, 38, 38, 0.3)",
              boxShadow: "0 0 40px rgba(220, 38, 38, 0.2)",
            }}
          >
            <ShieldOff className="w-12 h-12 text-red-500" />
          </div>
          
          <h1 className="text-3xl font-bold text-destructive mb-2">Access Denied</h1>
          <p className="text-muted-foreground">You have been banned from Nico Chat</p>
        </div>

        {/* Ban details card */}
        <div
          className="rounded-2xl p-6 mb-6 text-left"
          style={{
            background: "rgba(255, 255, 255, 0.05)",
            border: "1px solid rgba(220, 38, 38, 0.2)",
          }}
        >
          <div className="flex items-start gap-4">
            <AlertTriangle className="w-5 h-5 text-yellow-500 shrink-0 mt-0.5" />
            <div className="space-y-3">
              <div>
                <p className="text-sm text-muted-foreground">Account</p>
                <p className="font-semibold text-foreground">{userDisplayName}</p>
              </div>
              
              {bannedBy && (
                <div>
                  <p className="text-sm text-muted-foreground">Banned by</p>
                  <p className="font-semibold text-foreground">{bannedBy}</p>
                </div>
              )}
              
              {reason && (
                <div>
                  <p className="text-sm text-muted-foreground">Reason</p>
                  <p className="font-semibold text-foreground">{reason}</p>
                </div>
              )}
              
              <div>
                <p className="text-sm text-muted-foreground">Status</p>
                <p className="font-semibold text-destructive">Permanently Banned</p>
              </div>
            </div>
          </div>
        </div>

        {/* Help text */}
        <p className="text-sm text-muted-foreground mb-6">
          If you believe this is a mistake, please contact the administrator.
        </p>

        {/* Logout button */}
        <Button
          onClick={onLogout}
          className="w-full py-6 rounded-2xl font-semibold transition-all duration-200 hover:brightness-110"
          style={{
            background: "linear-gradient(135deg, hsl(0, 70%, 50%) 0%, hsl(0, 80%, 60%) 100%)",
            boxShadow: "0 4px 20px rgba(220, 38, 38, 0.3)",
          }}
        >
          <LogOut className="w-4 h-4 mr-2" />
          Sign Out
        </Button>
      </div>
    </div>
  );
};

export default BannedPage;
