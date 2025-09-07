import stripe from "@/lib/stripe";
import { ConvexHttpClient } from "convex/browser";
import Stripe from "stripe";
import { api } from "../../../../../convex/_generated/api";
import { Id } from "../../../../../convex/_generated/dataModel";

const convex = new ConvexHttpClient(process.env.NEXT_PUBLIC_CONVEX_URL!);

export async function POST(req: Request) {
  const body = await req.text();
  const signature = req.headers.get("stripe-signature") as string;

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(
      body,
      signature,
      process.env.STRIPE_WEBHOOK_SECRET as string
    );
  } catch (err) {
    console.error("Error constructing Stripe event:", err);
    return new Response("Webhook Error", { status: 400 });
  }

  try {
    switch (event.type) {
      case "checkout.session.completed":
        await handleCheckoutSessionCompleted(
          event.data.object as Stripe.Checkout.Session
        );
        break;

      case "customer.subscription.created":
      case "customer.subscription.updated":
        await handleSubscriptionUpsert(
          event.data.object as Stripe.Subscription,
          event.type
        );
        break;

      default:
        console.log("unhandled event type:", event.type);
        break;
    }
  } catch (err) {
    console.error("Error constructing Stripe event:", err);
    return new Response("Webhook Error", { status: 400 });
  }
  return new Response("Success", { status: 200 });
}

async function handleCheckoutSessionCompleted(
  session: Stripe.Checkout.Session
) {
  const courseId = session.metadata?.courseId;
  const stripeCustomerId = session.customer as string;

  if (!courseId || !stripeCustomerId) {
    console.error("Missing courseId or stripeCustomerId in session metadata");
  }

  const user = await convex.query(api.users.getUserByStripeCustomerId, {
    stripeCustomerId,
  });

  if (!user) {
    console.error("User not found");
    return;
  }

  await convex.mutation(api.purchases.recordPurchase, {
    userId: user._id,
    courseId: courseId as Id<"courses">,
    amount: session.amount_total as number,
    stripePurchaseId: session.id,
  });
  // todo: send a success email
}

async function handleSubscriptionUpsert(
  subscription: Stripe.Subscription,
  eventType: string
) {
  const stripeCustomerId = subscription.customer as string;
  const user = await convex.query(api.users.getUserByStripeCustomerId, {
    stripeCustomerId,
  });

  if (!user) {
    throw new Error(`User not found for ${stripeCustomerId}`);
  }

  try {
    await convex.mutation(api.subscriptions.upsertSubscription, {
      userId: user._id,
      stripeSubscriptionId: subscription.id,
      status: subscription.status,
      planType: subscription.items.data[0]?.plan.interval as "month" | "year",
      currentPeriodStart: subscription.items.data[0]?.current_period_start,
      currentPeriodEnd: subscription.items.data[0]?.current_period_end,
      cancelAtPeriodEnd: subscription.cancel_at_period_end,
    });

    console.log(
      `Successfully handled ${eventType} for subscription ${subscription.id}`
    );
  } catch (error) {
    console.error(
      `Error handling ${eventType} for subscription ${subscription.id}:`,
      error
    );
    // TODO: trigger email notification
  }
}
