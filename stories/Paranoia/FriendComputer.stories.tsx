import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { FriendComputerMessage } from "../../apps/web/src/components/paranoia/FriendComputerMessage";

const meta: Meta<typeof FriendComputerMessage> = {
  title: "Paranoia/FriendComputerMessage",
  component: FriendComputerMessage,
  parameters: {
    layout: "centered",
  },
  argTypes: {
    type: {
      control: "select",
      options: ["announcement", "warning", "mandatory", "treason"],
    },
    animated: {
      control: "boolean",
    },
    showLogo: {
      control: "boolean",
    },
  },
};

export default meta;
type Story = StoryObj<typeof FriendComputerMessage>;

export const Announcement: Story = {
  args: {
    type: "announcement",
    message: "All citizens are reminded that today is Mandatory Fun Day. Report to your designated Fun Zone immediately.",
    showLogo: true,
  },
};

export const Warning: Story = {
  args: {
    type: "warning",
    message: "Sector 7-G has been temporarily restricted due to suspected Communist activity. Please use alternate routes.",
    showLogo: true,
  },
};

export const Mandatory: Story = {
  args: {
    type: "mandatory",
    message: "Happiness is mandatory. Unhappiness is treason. Treason is punishable by death. Have a nice day!",
    showLogo: true,
  },
};

export const Treason: Story = {
  args: {
    type: "treason",
    message: "CITIZEN JOH-R-SON-1 has been terminated for unauthorized knowledge. Please forget all memories of this citizen.",
    showLogo: true,
  },
};

export const Animated: Story = {
  args: {
    type: "mandatory",
    message: "Attention Citizens: The Computer has determined that all citizens must smile for the next 24 hours. This is for your own happiness.",
    animated: true,
    showLogo: true,
  },
  parameters: {
    docs: {
      description: {
        story: "Message with typing animation effect",
      },
    },
  },
};

export const NoLogo: Story = {
  args: {
    type: "announcement",
    message: "Please report to your supervisor for your weekly loyalty check.",
    showLogo: false,
  },
};

export const WithDismiss: Story = {
  args: {
    type: "mandatory",
    message: "You have been selected for a random security screening. Please remain calm and trust The Computer.",
    showLogo: true,
    onDismiss: () => alert("Acknowledged!"),
  },
  parameters: {
    docs: {
      description: {
        story: "Message with acknowledge button (click to test)",
      },
    },
  },
};

export const AllTypes: Story = {
  render: () => (
    <div className="space-y-4 w-96">
      <FriendComputerMessage
        type="announcement"
        message="This is a standard announcement."
        showLogo={false}
      />
      <FriendComputerMessage
        type="warning"
        message="This is a warning message."
        showLogo={false}
      />
      <FriendComputerMessage
        type="mandatory"
        message="This is a mandatory notice."
        showLogo={false}
      />
      <FriendComputerMessage
        type="treason"
        message="This is a treason alert."
        showLogo={false}
      />
    </div>
  ),
  parameters: {
    docs: {
      description: {
        story: "All message types for comparison",
      },
    },
  },
};

export const LongMessage: Story = {
  args: {
    type: "mandatory",
    message:
      "Attention all citizens of Alpha Complex. The Computer has determined that the current productivity levels are below acceptable parameters. Effective immediately, all rest periods are suspended until further notice. Remember: The Computer is your friend. Working is mandatory. Resting is a privilege. Privileges are earned through loyalty. Loyalty is demonstrated through productivity. Be productive. Be happy. The Computer loves you.",
    showLogo: true,
  },
};
