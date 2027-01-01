<?php

namespace App\Notifications;

use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;

/** A short email about the account, never about the tasks. */
class AccountNotice extends Notification
{
    public function __construct(
        public readonly string $subject,
        public readonly string $what,
        public readonly string $next,
    ) {}

    /** @return list<string> */
    public function via(): array
    {
        return ['mail'];
    }

    public function toMail(): MailMessage
    {
        return (new MailMessage)
            ->subject(config()->string('app.name').': '.$this->subject)
            ->greeting($this->subject)
            ->line($this->what)
            ->line($this->next);
    }
}
