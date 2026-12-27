package uy.miga.users;

import org.junit.jupiter.api.Test;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import java.util.ArrayList;
import java.util.concurrent.CompletableFuture;
import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.*;

class PasswordResetDispatcherTest {
    @Test void dispatchIsAsynchronousAndBoundedAndNeverRunsOverflowInline() throws Exception {
        PasswordResetService service = mock(PasswordResetService.class);
        CountDownLatch entered = new CountDownLatch(1);
        CountDownLatch release = new CountDownLatch(1);
        AtomicReference<Thread> worker = new AtomicReference<>();
        doAnswer(invocation -> {
            worker.set(Thread.currentThread());
            entered.countDown();
            release.await(10, TimeUnit.SECONDS);
            return null;
        }).when(service).request("blocking@example.test");
        PasswordResetDispatcher dispatcher = new PasswordResetDispatcher(service);
        try {
            CompletableFuture<Void> first = dispatcher.submit("blocking@example.test");
            assertThat(entered.await(5, TimeUnit.SECONDS)).isTrue();
            assertThat(first.isDone()).isFalse();
            assertThat(worker.get()).isNotSameAs(Thread.currentThread());

            var queued = new ArrayList<CompletableFuture<Void>>();
            for (int i = 0; i < 128; i++) queued.add(dispatcher.submit("queued-" + i + "@example.test"));
            assertThat(queued).allMatch(future -> !future.isDone());
            assertThat(dispatcher.submit("overflow@example.test").isDone()).isTrue();
            verify(service, never()).request("overflow@example.test");
            release.countDown();
            first.get(5, TimeUnit.SECONDS);
            CompletableFuture.allOf(queued.toArray(CompletableFuture[]::new)).get(5, TimeUnit.SECONDS);
            verify(service, never()).request("overflow@example.test");
        } finally {
            release.countDown();
            dispatcher.close();
        }
    }

    @Test void workerSurvivesFailureAndDoesNotPropagateExceptionToRequest() throws Exception {
        PasswordResetService service = mock(PasswordResetService.class);
        doThrow(new IllegalStateException("synthetic")).when(service).request("failed@example.test");
        PasswordResetDispatcher dispatcher = new PasswordResetDispatcher(service);
        try {
            dispatcher.submit("failed@example.test").get(5, TimeUnit.SECONDS);
            dispatcher.submit("another@example.test").get(5, TimeUnit.SECONDS);
            verify(service).request("another@example.test");
        } finally {
            dispatcher.close();
        }
    }
}
