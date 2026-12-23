import type { Meta, StoryObj } from "@storybook/react-vite";
import { FileSearch, WifiOff } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "./alert.tsx";
import { Button } from "./button.tsx";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "./card.tsx";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "./empty.tsx";
import { ReportStatus } from "./report-status.tsx";
import { Skeleton } from "./skeleton.tsx";
import { Spinner } from "./spinner.tsx";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "./tabs.tsx";

const meta = { title: "Components/Feedback" } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const Statuses: Story = {
  render: () => (
    <div className="flex max-w-md flex-wrap gap-2">
      <ReportStatus status="open" />
      <ReportStatus status="in_progress" />
      <ReportStatus status="in_progress" viaToken />
      <ReportStatus status="fix_ready" />
      <ReportStatus status="confirmed" />
      <ReportStatus status="closed" />
    </div>
  ),
};

export const Nothing: Story = {
  render: () => (
    <Empty className="w-96 border">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <FileSearch />
        </EmptyMedia>
        <EmptyTitle>No reports yet</EmptyTitle>
        <EmptyDescription>Reports that you send from the extension show up here.</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button>Get the extension</Button>
      </EmptyContent>
    </Empty>
  ),
};

export const Problems: Story = {
  render: () => (
    <div className="grid w-96 gap-3">
      <Alert>
        <WifiOff />
        <AlertTitle>You are offline</AlertTitle>
        <AlertDescription>The capture is saved on this device.</AlertDescription>
      </Alert>
      <Alert variant="destructive">
        <AlertTitle>The report was not sent</AlertTitle>
        <AlertDescription>Nothing is lost. Try again in a moment.</AlertDescription>
      </Alert>
    </div>
  ),
};

export const Loading: Story = {
  render: () => (
    <div className="grid w-80 gap-3">
      <Skeleton className="h-6 w-2/3" />
      <Skeleton className="h-24" />
      <Spinner />
    </div>
  ),
};

export const CardWithTabs: Story = {
  render: () => (
    <Card className="w-96">
      <CardHeader>
        <CardTitle>Total is wrong</CardTitle>
        <CardDescription>4 steps, 3 requests, 1 error</CardDescription>
      </CardHeader>
      <CardContent>
        <Tabs defaultValue="steps">
          <TabsList>
            <TabsTrigger value="steps">Steps</TabsTrigger>
            <TabsTrigger value="console">Console</TabsTrigger>
          </TabsList>
          <TabsContent value="steps">Clicked Clear order</TabsContent>
          <TabsContent value="console" className="font-mono text-sm">
            TypeError: discount is undefined
          </TabsContent>
        </Tabs>
      </CardContent>
    </Card>
  ),
};
