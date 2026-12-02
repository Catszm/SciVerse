use std::{net::SocketAddr, path::PathBuf};

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    let db_path = std::env::var("SCIVERSE_DATABASE_PATH")
        .map(PathBuf::from)
        .unwrap_or_else(|_| PathBuf::from("data/sciverse.db"));
    sciverse_server::db::init_db(&db_path)?;
    let app = sciverse_server::app(sciverse_server::AppState { db_path });
    let address: SocketAddr = std::env::var("SCIVERSE_BIND_ADDR").unwrap_or_else(|_|"127.0.0.1:3001".into()).parse()?;
    let listener = tokio::net::TcpListener::bind(address).await?;
    println!("科创宇宙 API 已启动：http://{address}");
    axum::serve(listener, app).await?;
    Ok(())
}
