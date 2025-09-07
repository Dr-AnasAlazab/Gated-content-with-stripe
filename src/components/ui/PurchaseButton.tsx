"use client";
import React, { useState } from "react";
import { Id } from "../../../convex/_generated/dataModel";
import { useUser } from "@clerk/nextjs";
import { useAction, useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import { Button } from "./button";
import { Loader2Icon } from "lucide-react";
import { toast } from "sonner";

export default function PurchaseButton({
  courseId,
}: {
  courseId: Id<"courses">;
}) {
  const { user } = useUser();
  const [isLoading, setIsLoading] = useState(false);
  const createCheckoutSession = useAction(api.stripe.createCheckoutSession);

  const userData = useQuery(api.users.getUserByClerkId, {
    clerkId: user?.id ?? "",
  });

  const userAccess = useQuery(
    api.users.getUserAccess,
    userData ? { userId: userData?._id, courseId } : "skip"
  ) || { hasAccess: false };

  const handlePurchase = async () => {
    if (!user) {
      return toast.error("Please log in to purchase this course.");
    }
    setIsLoading(true);

    try {
      const { checkoutUrl } = await createCheckoutSession({ courseId });
      if (checkoutUrl) {
        window.location.href = checkoutUrl;
      } else {
        throw new Error("Checkout URL not found");
      }
    } catch (error: any) {
      if (error.message.includes("Rate limit exceeded")) {
        toast.error(
          "You have exceeded the rate limit for purchasing courses. Please try again later."
        );
      } else {
        toast.error(
          error.message || "An error occurred while processing your purchase."
        );
      }
    } finally {
      setIsLoading(false);
    }
  };

  // ✅ Component return value
  if (isLoading) {
    return (
      <Button variant="outline" disabled>
        <Loader2Icon className="mr-2 size-4 animate-spin" />
        Processing...
      </Button>
    );
  }

  if (userAccess.hasAccess) {
    return (
      <Button variant="outline" disabled>
        Enrolled
      </Button>
    );
  }

  return (
    <Button variant="outline" onClick={handlePurchase} disabled={isLoading}>
      Enroll Now
    </Button>
  );
}
