package main

import (
	"fmt"
	"os"
	"os/signal"
	"syscall"
	"github.com/nats-io/nats.go"
)

func main() {
	nc, _ := nats.Connect(nats.DefaultURL)
	
	// Server that echoes with a reply field
	nc.Subscribe("test.cross.echo", func(msg *nats.Msg) {
		fmt.Println("Go server received, reply:", msg.Reply)
		if msg.Reply != "" {
			serverInbox := nats.NewInbox()
			fmt.Println("Go server sending response with reply:", serverInbox)
			response := nats.NewMsg(msg.Reply)
			response.Reply = serverInbox
			response.Data = []byte("hello from go")
			nc.PublishMsg(response)
		}
	})
	
	fmt.Println("Go server listening on test.cross.echo")
	
	signalCh := make(chan os.Signal, 1)
	signal.Notify(signalCh, syscall.SIGINT)
	<-signalCh
	nc.Drain()
}
