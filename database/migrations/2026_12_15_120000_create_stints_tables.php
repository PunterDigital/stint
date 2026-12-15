<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // PHP decides which names are the same. MySQL's usual collation also finds "café" and
        // "cafe" equal, and the unique tag name would then refuse the second one. SQLite
        // compares exactly by itself.
        $exact = in_array(DB::getDriverName(), ['mysql', 'mariadb'], true) ? 'utf8mb4_bin' : null;

        Schema::table('users', function (Blueprint $table) {
            // IANA name. Days in the history are the user's days, not UTC's.
            $table->string('timezone', 64)->default('UTC');
        });

        Schema::create('tags', function (Blueprint $table) use ($exact) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('name', 40)->collation($exact);
            $table->string('color', 16);
            $table->timestamps();

            $table->unique(['user_id', 'name']);
        });

        Schema::create('stints', function (Blueprint $table) use ($exact) {
            // Made by the client, so a start can be shown (and queued offline) before the
            // server answers, and replaying it is harmless.
            $table->uuid('id')->primary();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('title', 200);
            // Lower-cased, punctuation-free title: "how long does X take" groups on it.
            $table->string('title_key', 200)->collation($exact);
            $table->dateTime('started_at');
            $table->dateTime('ended_at')->nullable();
            $table->unsignedSmallInteger('planned_minutes')->nullable();
            $table->string('source', 12)->default('web');
            $table->timestamps();

            $table->index(['user_id', 'started_at']);
            $table->index(['user_id', 'title_key']);
            $table->index(['user_id', 'ended_at']);
        });

        Schema::create('stint_tag', function (Blueprint $table) {
            $table->foreignUuid('stint_id')->constrained()->cascadeOnDelete();
            $table->foreignId('tag_id')->constrained()->cascadeOnDelete();

            $table->primary(['stint_id', 'tag_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('stint_tag');
        Schema::dropIfExists('stints');
        Schema::dropIfExists('tags');
        Schema::table('users', fn (Blueprint $table) => $table->dropColumn('timezone'));
    }
};
