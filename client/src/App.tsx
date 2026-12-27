import { useState } from "react";
import { Switch, Route } from "wouter";
import { queryClient, apiRequest } from "./lib/queryClient";
import { QueryClientProvider, useQuery, useMutation } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ThemeProvider } from "@/components/ThemeProvider";
import { Dashboard } from "@/components/Dashboard";
import { type ClassPass, type InsertClassPass } from "@shared/schema";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/useAuth";
import { isUnauthorizedError } from "@/lib/authUtils";
import Landing from "@/pages/Landing";
import NotFound from "@/pages/not-found";
import Spending from "@/pages/Spending";


// Separate component for authenticated dashboard view
function AuthenticatedApp() {
  const { toast } = useToast();
  
  // Handle unauthorized errors by redirecting to login
  const handleError = (error: Error, fallbackMessage: string) => {
    if (isUnauthorizedError(error)) {
      window.location.href = '/api/login';
      return;
    }
    toast({
      title: "Error",
      description: error.message || fallbackMessage,
      variant: "destructive",
    });
  };
  
  // Fetch all class passes for authenticated user
  const { data: passes = [] } = useQuery<ClassPass[]>({
    queryKey: ['/api/class-passes'],
  });

  // Mutation for adding a new pass
  const addPassMutation = useMutation({
    mutationFn: async (data: InsertClassPass & { paidOn: string }) => {
      const response = await apiRequest('POST', '/api/class-passes', data);
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/class-passes'] });
      toast({
        title: "Pass Added",
        description: "Your new class pass has been added successfully.",
      });
    },
    onError: (error: Error) => {
      handleError(error, "Failed to add class pass");
    },
  });

  // Mutation for check-in (class packs)
  const checkInMutation = useMutation({
    mutationFn: async ({ passId, visitedOn }: { passId: string; visitedOn: string }) => {
      const response = await apiRequest('POST', `/api/class-passes/${passId}/check-in`, { visitedOn });
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/class-passes'] });
      toast({
        title: "Checked In",
        description: "Successfully checked in to your class!",
      });
    },
    onError: (error: Error) => {
      handleError(error, "Failed to check in");
    },
  });

  // Mutation for logging usage session (usage-based tracking)
  const logSessionMutation = useMutation({
    mutationFn: async (data: { passId: string; sessionDate: Date; units: number; costPerUnit?: number; taxRate: number }) => {
      const response = await apiRequest('POST', `/api/usage-sessions`, data);
      return response.json();
    },
    onSuccess: (_, variables) => {
      // Invalidate both the passes list and the analytics for the specific pass
      queryClient.invalidateQueries({ queryKey: ['/api/class-passes'] });
      queryClient.invalidateQueries({ queryKey: ['/api/class-passes', variables.passId, 'analytics'] });
      toast({
        title: "Session Logged",
        description: "Your usage session has been logged successfully!",
      });
    },
    onError: (error: Error) => {
      handleError(error, "Failed to log session");
    },
  });

  // Mutation for extending a pass
  const extendPassMutation = useMutation({
    mutationFn: async ({ passId, data }: { passId: string; data: { additionalClasses: number; additionalCost: number; taxRate: number; paidOn: string } }) => {
      const response = await apiRequest('POST', `/api/class-passes/${passId}/extend`, data);
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/class-passes'] });
      toast({
        title: "Pass Extended",
        description: "Your class pass has been extended successfully!",
      });
    },
    onError: (error: Error) => {
      handleError(error, "Failed to extend pass");
    },
  });

  // Mutation for renewing a membership or adding to a prepaid balance
  const renewMutation = useMutation({
    mutationFn: async ({ passId, data }: { passId: string; data: { amount: number; taxRate: number; paidOn: string } }) => {
      const response = await apiRequest('POST', `/api/class-passes/${passId}/renew`, data);
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/class-passes'] });
      toast({
        title: "Payment Recorded",
        description: "Your payment has been added to this pass.",
      });
    },
    onError: (error: Error) => {
      handleError(error, "Failed to record the payment");
    },
  });

  // Mutation for archiving a pass
  const archivePassMutation = useMutation({
    mutationFn: async (passId: string) => {
      const response = await apiRequest('POST', `/api/class-passes/${passId}/archive`);
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/class-passes'] });
      toast({
        title: "Pass Archived",
        description: "Your class pass has been archived and hidden from view.",
      });
    },
    onError: (error: Error) => {
      handleError(error, "Failed to archive pass");
    },
  });

  const handleCheckIn = (passId: string, visitedOn: string) => {
    checkInMutation.mutate({ passId, visitedOn });
  };

  const handleLogSession = (data: { passId: string; sessionDate: Date; units: number; costPerUnit?: number; taxRate: number }) => {
    logSessionMutation.mutate(data);
  };

  const handleAddPass = (data: InsertClassPass & { paidOn: string }) => {
    addPassMutation.mutate(data);
  };

  const handleExtendPass = (passId: string, data: { additionalClasses: number; additionalCost: number; taxRate: number; paidOn: string }) => {
    extendPassMutation.mutate({ passId, data });
  };

  const handleRenew = (passId: string, data: { amount: number; taxRate: number; paidOn: string }) => {
    renewMutation.mutate({ passId, data });
  };

  const handleArchive = (passId: string) => {
    archivePassMutation.mutate(passId);
  };

  return (
    <Dashboard 
      passes={passes}
      onCheckIn={handleCheckIn}
      onLogSession={handleLogSession}
      onAddPass={handleAddPass}
      onExtendPass={handleExtendPass}
      onRenew={handleRenew}
      onArchive={handleArchive}
    />
  );
}

// Main router that switches between landing and dashboard
function PassesRouter() {
  const { isAuthenticated, isLoading } = useAuth();
  
  // Show landing page while loading or if not authenticated
  if (isLoading || !isAuthenticated) {
    return <Landing />;
  }

  return (
    <Switch>
      <Route path="/spending" component={Spending} />
      <Route component={AuthenticatedApp} />
    </Switch>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <ThemeProvider defaultTheme="light">
          <div className="h-screen flex flex-col bg-background">
            <PassesRouter />
          </div>
          <Toaster />
        </ThemeProvider>
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
